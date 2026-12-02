"""Import the original SQLite workspace and append a realistic learning dataset."""

import argparse
import asyncio
import json
from pathlib import Path

from app.dataset import DatasetSize, copy_sqlite, populate, report
from app.db import Session, engine


async def main(args):
    async with Session() as db:
        if args.import_sqlite:
            imported = await copy_sqlite(db, Path(args.import_sqlite).resolve())
            print(json.dumps({"sqlite_import": imported}))
        if args.seed_realistic:
            result = await populate(
                db,
                DatasetSize(
                    users=args.users,
                    projects=args.projects,
                    tasks=args.tasks,
                    tickets=args.tickets,
                    documents=args.documents,
                    activities=args.activities,
                ),
            )
        else:
            result = await report(db)
        await db.commit()
        destination = Path(".local/dataset-report.json")
        destination.parent.mkdir(exist_ok=True)
        destination.write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps(result, indent=2))
    await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--import-sqlite")
    parser.add_argument("--seed-realistic", action="store_true")
    for name, default in vars(DatasetSize()).items():
        parser.add_argument(f"--{name}", type=int, default=default)
    asyncio.run(main(parser.parse_args()))
