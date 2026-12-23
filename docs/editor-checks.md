# Check a page and prepare a release

## Review the current draft

Open the status icon between **More** and the path. The percentage measures
metadata. The SEO title and description should contain text within the
60 and 160 character recommendations. Visible pages also need a navigation name.

Select **Check links and content**. Studio reads the current editor frame.
The report lists empty text, rich text, link and image fields, bricks whose
recognised fields are all empty and images without an alt attribute. An empty
alt attribute is allowed for decorative images. Optional fields do not lower
the metadata percentage. Recheck after making changes.

![Page quality details in the English contact page](images/page-quality.png)

A missing fragment on the current page or a known unpublished target needs
review. Up to 24 internal references and root-relative paths are checked per
run using your normal access rights. A path must match the current site.
A verified link means the editor located the reference or anchor. This does
not test the public web server. External URLs, inaccessible targets, custom
routes and excess targets may remain unverified. No third-party requests are
made. The warning is advisory. Existing publish validation still applies.

## Prepare publication

Save the drafts first. Open **Schedule** on a parent page or the overview of
a document folder. Choose **Schedule publication**, select the child pages,
check their version numbers and choose a future date in your browser's time
zone. Confirm the paths and time. Each page has its own schedule and
permission check. There is no atomic switch across pages. Inspect the
result beside each item and correct any failures individually. Existing
schedules are managed on the individual page.

![Two page versions selected for a scheduled release](images/schedule-pages.png)

## Work with other editors

Create a **Task** or **Review request** in Notes. Include a mention such as
`@editor` separated by spaces. Use **Mentions of me** in the notes overview
to filter the recent entries you can read. Notes are shared and do not
change approval state. Use the configured workflow for actual approval.

Press Ctrl+K for pinned administration shortcuts and recent visible items.
Type to search across records. Existing saved object and asset filters
remain attached to your profile.

## Restore a selection

Review the paths before confirming a multi-item restore. Studio attempts
shallower paths first so that parents can be restored before children.
Errors identify the path. Failed items remain selected for review.

## Inspect the installation

Administrators can open Settings and expand **Registered bundles**.
The database indicator checks the readiness endpoint. Job counts and names
of failed last runs come from the scheduler. The bundle list shows the
versions reported by this installation. Use Refresh to repeat the checks.
The following isolated test installation shows two failed jobs.

![An example of system health with a working database and two failed jobs](images/system-health.png)
