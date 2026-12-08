"""Compose the terminal business outcome after validation, publication and Pages."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path

env = os.environ
root = Path(os.environ.get("REPORT_DIR", "/tmp/report"))


def report(name):
    files = list(root.rglob(name + ".json"))
    return json.loads(files[0].read_text()) if len(files) == 1 else {}


coverage = report("coverage")
if coverage.get("sourceCommit") != env["GITHUB_SHA"]:
    coverage = {}
managers = report("managers")
emblems = report("emblems")
added = sum(
    m.get("added", 0) + m.get("reused", 0) for m in (coverage, managers, emblems)
)
if env["VALIDATE"] != "success":
    status = "VALIDATION_FAILED"
elif env["COLLECT"] != "success":
    status = "VALIDATION_FAILED" if env.get("VERIFY") == "failure" else "SYSTEM_FAILED"
elif env["PUBLISH"] == "failure":
    status = "DEPLOY_FAILED" if env.get("SHA") else "PUBLISH_FAILED"
elif added and env["PUBLISH"] != "success":
    status = "PARTIAL_SUCCESS"
elif (
    emblems.get("errors")
    or managers.get("errors")
    or coverage.get("providerErrors")
    or coverage.get("notAttempted")
):
    status = (
        "PARTIAL_SUCCESS"
        if added
        or coverage.get("attempted", 0)
        > coverage.get("results", {}).get("provider_error", 0)
        else "PROVIDER_BLOCKED"
    )
else:
    status = "SUCCESS_WITH_CHANGES" if added else "SUCCESS_NO_CHANGES"
snapshot = report("after") or report("before")
reason = (
    "published"
    if env.get("SHA")
    else (
        "collection_failed"
        if env["COLLECT"] != "success"
        else (
            "no_new_changes"
            if not added
            else "staged_for_pr" if env.get("STAGED_BRANCH")
            else "stage_failed" if env.get("STAGE") == "failure"
            else "disabled" if env.get("ENABLED") != "true" else "publish_failed"
        )
    )
)
r = {
    "finished": datetime.now(timezone.utc).isoformat(),
    "started": coverage.get("started"),
    "publishReason": reason,
    "inventory": {
        key: snapshot.get(key)
        for key in (
            "profiles",
            "totals",
            "worldReviews",
            "managerPriorityPhotos",
            "emblems",
            "inductedPlayers",
        )
    },
    "run": env["GITHUB_RUN_ID"],
    "url": f'{env["GITHUB_SERVER_URL"]}/{env["GITHUB_REPOSITORY"]}/actions/runs/{env["GITHUB_RUN_ID"]}',
    "event": env["GITHUB_EVENT_NAME"],
    "status": status,
    "collect": env["COLLECT"],
    "validate": env["VALIDATE"],
    "publish": env["PUBLISH"],
    "publishEnabled": env.get("ENABLED") == "true",
    "commit": env.get("SHA") or None,
    "mainApplied": added if env.get("SHA") else 0,
    "stagedBranch": env.get("STAGED_BRANCH") or None,
    "stage": env.get("STAGE") or None,
    "pagesVerified": env["PUBLISH"] == "success",
    "players": coverage,
    "managers": managers,
    "emblems": emblems,
    "cron": "17 */3 * * *",
}
Path("/tmp/latest.json").write_text(json.dumps(r, ensure_ascii=False, indent=2) + "\n")
with open(env["GITHUB_STEP_SUMMARY"], "a") as f:
    print(
        f"**{status}** · acquired/reused {added} · applied to main {r['mainApplied']} · Pages verified {r['pagesVerified']}",
        file=f,
    )
