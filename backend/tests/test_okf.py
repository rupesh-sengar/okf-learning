from app import okf
from conftest import auth


async def test_okf_index_and_concept_are_available_through_authenticated_api(client):
    assert (await client.get("/api/okf")).status_code == 401
    headers = await auth(client, "sam")
    index = (await client.get("/api/okf", headers=headers)).json()
    assert index["metadata"]["okf_version"] == "0.3"
    assert "](tasks/)" in index["body"]

    response = await client.post(
        "/api/tools/read_okf/execute",
        headers=headers,
        json={"arguments": {"path": "tasks/overdue.md"}},
    )
    concept = response.json()["data"]
    assert concept["concept_id"] == "tasks/overdue"
    assert concept["metadata"]["sources"][0]["resource"] == "task-records.md"
    assert (concept["status"], concept["trust"], concept["freshness"]) == (
        "draft",
        "unverified",
        "unspecified",
    )
    assert "strictly before" in concept["body"]
    assert "get_workspace_summary" in concept["body"]
    assert concept["url"] == "/knowledge?okf=tasks%2Foverdue.md"


async def test_okf_never_reads_hidden_files_or_paths_outside_bundle(
    client, tmp_path, monkeypatch
):
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    outside = tmp_path / "outside.md"
    outside.write_text("---\ntype: Private\n---\nOutside bundle")
    (bundle / "link.md").symlink_to(outside)
    (bundle / ".hidden.md").write_text(outside.read_text())
    (bundle / "README.md").write_text("# Ordinary Markdown")
    monkeypatch.setattr(okf, "BUNDLE_ROOT", bundle)
    headers = await auth(client)
    for path in ("../outside.md", ".hidden.md", "link.md", "README.md", str(outside)):
        response = await client.get("/api/okf", params={"path": path}, headers=headers)
        assert response.status_code == 404


def test_okf_reports_current_verification_and_freshness_independently(
    tmp_path, monkeypatch
):
    monkeypatch.setattr(okf, "BUNDLE_ROOT", tmp_path)
    (tmp_path / "reviewed.md").write_text(
        """---
type: Metric
generated: {by: "process:rewrite", at: "2026-11-27"}
verified:
  - {by: "human:reviewer", at: "2026-11-26T23:59:59Z"}
  - {by: "process:check", at: "2026-11-27T00:00:00Z"}
stale_after: "2000-01-01"
---
# Sample metric
"""
    )
    page = okf.read_page("reviewed.md")
    assert page["trust"] == "machine-confirmed"
    assert page["freshness"] == "stale"
