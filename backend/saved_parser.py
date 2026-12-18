import re

_POST = re.compile(r"https?://(?:www\.)?instagram\.com/(reels?|p|share(?:/(?:reel|p))?)/([A-Za-z0-9_-]+)/?")


def normalize_instagram_url(url: str) -> str:
    """Keep share tokens distinct from post IDs until the home worker resolves them."""
    if not url:
        return ""
    clean = url.strip().split("?")[0].split("#")[0]
    match = _POST.fullmatch(clean)
    if not match:
        return clean
    kind, token = match.groups()
    if kind == "reels":
        kind = "reel"
    suffix = "" if kind.startswith("share") else "/"
    return f"https://www.instagram.com/{kind}/{token}{suffix}"
