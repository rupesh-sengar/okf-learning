"""Manage an isolated PostgreSQL cluster for this checkout, without global services."""

import argparse
import asyncio
import json
import os
from pathlib import Path
import secrets
import shlex
import shutil
import socket
import subprocess
import sys

import asyncpg
from dotenv import set_key

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".local" / "postgres"
DATA = LOCAL / "data"
SOCKET = LOCAL / "socket"
CONFIG = LOCAL / "connection.json"
PORT = 55432
ROLE = "orbit_app"
DATABASE = "orbit_learning"


def executable(name):
    candidates = [
        Path(os.environ.get("ORBIT_PG_BIN", "/opt/homebrew/opt/postgresql@17/bin"))
        / name
    ]
    resolved = shutil.which(name)
    if resolved:
        candidates.append(Path(resolved))
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    raise RuntimeError(
        f"{name} is unavailable. Install PostgreSQL 17 or set ORBIT_PG_BIN."
    )


def run(args):
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(
            result.stderr.strip() or result.stdout.strip() or "Database command failed"
        )


def running():
    return (
        DATA.exists()
        and subprocess.run(
            [executable("pg_ctl"), "-D", str(DATA), "status"], capture_output=True
        ).returncode
        == 0
    )


def start():
    LOCAL.mkdir(parents=True, exist_ok=True, mode=0o700)
    SOCKET.mkdir(exist_ok=True, mode=0o700)
    if running():
        print(f"Project PostgreSQL is already running on 127.0.0.1:{PORT}.")
        return
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", PORT))
        except OSError:
            raise RuntimeError(
                f"Port {PORT} is in use by another process; no existing server was changed."
            )
    if not (DATA / "PG_VERSION").exists():
        run(
            [
                executable("initdb"),
                "-D",
                str(DATA),
                "-U",
                "orbit_admin",
                "-E",
                "UTF8",
                "--locale=C",
                "--auth-local=trust",
                "--auth-host=scram-sha-256",
            ]
        )
    options = shlex.join(["-h", "127.0.0.1", "-p", str(PORT), "-k", str(SOCKET)])
    run(
        [
            executable("pg_ctl"),
            "-D",
            str(DATA),
            "-l",
            str(LOCAL / "server.log"),
            "-o",
            options,
            "-w",
            "start",
        ]
    )
    print(f"Started project PostgreSQL on 127.0.0.1:{PORT}.")


async def provision():
    if CONFIG.exists():
        config = json.loads(CONFIG.read_text())
        password = config["password"]
    else:
        password = secrets.token_urlsafe(32)
        CONFIG.write_text(
            json.dumps(
                {"port": PORT, "role": ROLE, "database": DATABASE, "password": password}
            )
        )
        CONFIG.chmod(0o600)
    connection = await asyncpg.connect(
        host=str(SOCKET), port=PORT, user="orbit_admin", database="postgres"
    )
    try:
        if not await connection.fetchval(
            "SELECT 1 FROM pg_roles WHERE rolname = $1", ROLE
        ):
            await connection.execute(
                f"CREATE ROLE {ROLE} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE"
            )
        # The generated secret is transmitted as a bound value, then kept only in
        # memory while executing DDL. Never print the statement or connection URL.
        statement = await connection.fetchval(
            "SELECT format('ALTER ROLE %I PASSWORD %L', $1::text, $2::text)",
            ROLE,
            password,
        )
        await connection.execute(statement)
        if not await connection.fetchval(
            "SELECT 1 FROM pg_database WHERE datname = $1", DATABASE
        ):
            await connection.execute(f"CREATE DATABASE {DATABASE} OWNER {ROLE}")
    finally:
        await connection.close()
    return f"postgresql+asyncpg://{ROLE}:{password}@127.0.0.1:{PORT}/{DATABASE}"


def setup():
    start()
    url = asyncio.run(provision())
    environment = {**os.environ, "DATABASE_URL": url}
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=ROOT,
        env=environment,
        check=True,
    )
    command = [sys.executable, "backend/manage_data.py", "--seed-realistic"]
    if (ROOT / "orbit.db").exists():
        command.extend(["--import-sqlite", str(ROOT / "orbit.db")])
    subprocess.run(command, cwd=ROOT, env=environment, check=True)
    env_path = ROOT / ".env"
    if not env_path.exists():
        env_path.write_text((ROOT / ".env.example").read_text())
    set_key(str(env_path), "DATABASE_URL", url, quote_mode="always")
    env_path.chmod(0o600)
    print(f"Ready: {DATABASE}, role {ROLE}, host 127.0.0.1, port {PORT}.")
    print(
        "Updated only DATABASE_URL in .env. Existing provider settings and SQLite data were preserved."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command", choices=["setup", "start", "stop", "status", "shell"]
    )
    args = parser.parse_args()
    try:
        if args.command == "setup":
            setup()
        elif args.command == "start":
            start()
        elif args.command == "stop":
            if running():
                run([executable("pg_ctl"), "-D", str(DATA), "-m", "fast", "-w", "stop"])
            print("Project PostgreSQL stopped. All data is retained.")
        elif args.command == "shell":
            if not CONFIG.exists():
                raise RuntimeError("Run npm run db:setup first.")
            config = json.loads(CONFIG.read_text())
            subprocess.run(
                [
                    executable("psql"),
                    "-h",
                    "127.0.0.1",
                    "-p",
                    str(PORT),
                    "-U",
                    ROLE,
                    "-d",
                    DATABASE,
                ],
                env={**os.environ, "PGPASSWORD": config["password"]},
                cwd=ROOT,
                check=True,
            )
        else:
            print(
                f"Project PostgreSQL: {'running' if running() else 'stopped'}; port {PORT}."
            )
    except (RuntimeError, subprocess.CalledProcessError):
        # Avoid displaying exceptions that could include a password-bearing URL.
        print(
            "Database operation failed. Check .local/postgres/server.log and the preceding command output.",
            file=sys.stderr,
        )
        sys.exit(1)
