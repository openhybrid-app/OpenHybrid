# GitHub organisation and public presentation assets

*Documentation-only assets for the public OpenHybrid GitHub presence. Nothing in
this directory is part of the shipped PWA or Android web root.*

## Assets

| File | Purpose | Source |
| --- | --- | --- |
| [`github-social-preview.png`](github-social-preview.png) | Repository social preview for [`openhybrid-app/OpenHybrid`](https://github.com/openhybrid-app/OpenHybrid), 1280×640 (GitHub's recommended 2:1 size, under 1 MB). | OpenHybrid mark from `assets/brand/icon.svg` plus real app screenshots from [`docs/screenshots/readme/`](../screenshots/readme/README.md), all synthetic data. |
| [`github-org-avatar.png`](github-org-avatar.png) | Organisation avatar for [`openhybrid-app`](https://github.com/openhybrid-app), 1024×1024 with circular-crop safe padding. | OpenHybrid mark from `assets/brand/icon.svg` on the brand background. |

The organisation profile repository
[`openhybrid-app/.github`](https://github.com/openhybrid-app/.github) holds the
public organisation landing page (`profile/README.md`), the hero banner, local
SVG badges and the selected synthetic app screenshots used there. The
application README retains the comprehensive product and technical detail.

All presentation assets are derived from the existing OpenHybrid identity and
real app captures with one fictional athlete and synthetic data. No personal
health, training, location or account data, remote analytics or tracking
services are included. The PNG files contain no author, camera or location
metadata.

## Remaining manual owner settings

GitHub's REST API does not set organisation avatars, pin organisation
repositories or upload a repository social preview. An organisation owner must
apply these three settings in the GitHub web interface:

1. **Organisation avatar** — open
   <https://github.com/organizations/openhybrid-app/settings/profile> and upload
   [`github-org-avatar.png`](github-org-avatar.png) (also available as
   `assets/avatar.png` in `openhybrid-app/.github`).
2. **Pin the primary repository** — open <https://github.com/openhybrid-app>,
   choose **Customize your pins** (or the profile edit control) and pin
   **OpenHybrid**.
3. **Repository social preview** — open
   <https://github.com/openhybrid-app/OpenHybrid/settings> → **Social preview**
   and upload [`github-social-preview.png`](github-social-preview.png).

Already applied through the organisation/repository API: display name
**OpenHybrid**, website <https://openhybrid.app>, organisation description,
repository description, homepage, topics and the public organisation profile.
