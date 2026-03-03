import json
import logging
import urllib.request
from pathlib import Path

logger = logging.getLogger(__name__)

DB_PATH      = Path(__file__).parent / "data" / "devices.json"
EXPRESS_URL  = "http://localhost:3001"


class DeviceDatabase:
    def __init__(self):
        self._db: dict        = {}   # static JSON
        self._api_cache: dict = {}   # results fetched from Express
        self._load()

    def _load(self):
        if not DB_PATH.exists():
            logger.warning(f"devices.json not found at {DB_PATH}; will rely on Express API.")
            return
        with open(DB_PATH, "r", encoding="utf-8") as f:
            raw = json.load(f)
        # Normalise all keys to lowercase for case-insensitive lookup
        self._db = {k.lower(): v for k, v in raw.items()}
        logger.info(f"Device database loaded: {len(self._db)} devices from JSON.")

    def _fetch_from_express(self, label_key: str) -> dict | None:
        """Query the Express API for a single device. Returns None on failure."""
        url = f"{EXPRESS_URL}/api/devices/{label_key}"
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=2) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if data.get("name"):
                    return data
        except Exception as exc:
            logger.debug(f"Express API lookup failed for '{label_key}': {exc}")
        return None

    def get_info(self, label: str) -> dict:
        """
        Return full device info for a label.
        Lookup order:
          1. Static devices.json  (fast, no network)
          2. In-memory cache from previous Express lookups
          3. Express REST API  (http://localhost:3001/api/devices/<label>)
          4. Minimal fallback dict
        """
        # Normalise: spaces → underscores, lowercase
        key = label.lower().replace(" ", "_")

        # 1 — static JSON (exact match)
        if key in self._db:
            return self._db[key]

        # 1b — static JSON (fuzzy: strip punctuation)
        stripped = key.replace("_", "").replace("-", "")
        for db_key, entry in self._db.items():
            if db_key.replace("_", "").replace("-", "") == stripped:
                return entry

        # 2 — in-memory API cache
        if key in self._api_cache:
            return self._api_cache[key]

        # 3 — Express REST API (try underscore, hyphen, and raw variants)
        hyphen_key = label.lower().replace(" ", "-").replace("_", "-")
        for attempt_key in dict.fromkeys([key, hyphen_key, label.lower()]):
            data = self._fetch_from_express(attempt_key)
            if data:
                self._api_cache[key] = data
                logger.info(f"Device '{label}' loaded from Express API.")
                return data

        # 4 — fallback
        logger.warning(f"Label '{label}' not found in database or Express API.")
        return {
            "name": label,
            "category": "Unknown",
            "description": "No description available for this device.",
            "uses": [],
            "image_url": "",
        }
