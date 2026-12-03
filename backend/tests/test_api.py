import json
import os
import pathlib
import sys
import tempfile
import pytest
from fastapi.testclient import TestClient

# Point DB to a clean temp file before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_tmp_db.name}"

from app.config import Settings, normalize_database_url  # noqa: E402
from app.main import app  # noqa: E402
from app.search_engine import search_engine  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    if os.path.exists(_tmp_db.name):
        os.remove(_tmp_db.name)


def _login(client: TestClient, phone: str = "+919876543210") -> dict:
    otp_res = client.post("/api/auth/send-otp", json={"phone": phone})
    assert otp_res.status_code == 200
    verify_res = client.post("/api/auth/verify-otp", json={"phone": phone, "otp": "1234"})
    assert verify_res.status_code == 200
    return verify_res.json()


def test_auth_role_options_and_store_verification(client: TestClient):
    auth_data = _login(client)
    assert auth_data["roles"] == ["customer", "seller"]
    assert len(auth_data["dummy_verified_stores"]) >= 4
    headers = {"Authorization": f"Bearer {auth_data['access_token']}"}

    # Dummy flow 1: select existing verified store
    first_store = auth_data["dummy_verified_stores"][0]
    sel = client.post("/api/stores/verify-address", json={"store_id": first_store["id"]}, headers=headers)
    assert sel.status_code == 200
    assert sel.json()["store"]["verifiable_store_number"].startswith("KM-VER-")

    # Dummy flow 2: submit new store address for head-office verification
    custom = client.post(
        "/api/stores/verify-address",
        json={"store_name": "Patel Kirana Point", "address": "14th Cross, Indiranagar"},
        headers=headers,
    )
    assert custom.status_code == 200
    body = custom.json()
    assert body["store"]["verifiable_store_id"].startswith("STR-BLR-")
    assert body["store"]["verifiable_store_number"].startswith("KM-VER-")
    assert body["store"]["verification_status"] == "verified"


def test_customer_radius_reshuffling_fuzzy_search_and_privacy(client: TestClient):
    r3 = client.get("/api/customer/feed?radius=3").json()
    r10 = client.get("/api/customer/feed?radius=10").json()
    r15 = client.get("/api/customer/feed?radius=15").json()

    # Expanding radius unlocks more stores, alters ETA window, and reshuffles catalog
    assert r3["nearby_store_count"] < r10["nearby_store_count"] < r15["nearby_store_count"]
    assert r3["eta_window"] != r10["eta_window"] != r15["eta_window"]
    assert r15["total_items"] >= r10["total_items"] >= r3["total_items"]
    assert len(r10["categories"]) >= 6
    assert len(r10["sponsored_items"]) >= 2

    # Fuzzy Elasticsearch-style typo search ("ata" -> "Atta")
    fuzzy = client.get("/api/customer/feed?radius=10&q=ata").json()
    assert any("Atta" in item["name"] for item in fuzzy["items"])

    # Privacy guarantee: NEVER expose seller cost_price or profit_margin_pct to customer
    raw_customer_payload = json.dumps(r10)
    assert "cost_price" not in raw_customer_payload
    assert "profit_margin_pct" not in raw_customer_payload


def test_seller_3_tabs_and_realtime_websocket_feed_refresh(client: TestClient):
    auth_data = _login(client)
    headers = {"Authorization": f"Bearer {auth_data['access_token']}"}
    sharma_id = auth_data["dummy_verified_stores"][0]["id"]

    # Tab 1: Insights & Transactions
    insights = client.get(f"/api/seller/insights?store_id={sharma_id}", headers=headers)
    assert insights.status_code == 200
    ins_json = insights.json()
    assert ins_json["total_money_transferred"] > 0
    assert ins_json["inventory_cost_held"] > 0
    assert ins_json["remaining_inventory_units"] > 0
    assert ins_json["avg_profit_margin_pct"] > 0
    assert len(ins_json["today_transactions"]) >= 1
    assert len(ins_json["past_transactions"]) >= 1

    # Tab 2: 2-col inventory + FAB add item triggers WebSocket feed refresh
    inv_before = client.get(f"/api/seller/inventory?store_id={sharma_id}", headers=headers).json()
    assert len(inv_before) >= 5
    assert "profit_margin_pct" in inv_before[0]
    assert "cost_price" in inv_before[0]

    with client.websocket_connect("/ws/feed") as ws:
        created = client.post(
            f"/api/seller/inventory?store_id={sharma_id}",
            json={
                "name": "Organic Kashmiri Saffron Honey",
                "category": "Breakfast & Instant",
                "unit": "250 g",
                "price": 320,
                "cost_price": 224,
                "profit_margin_pct": 30.0,
                "quantity": 15,
            },
            headers=headers,
        )
        assert created.status_code == 200
        created_item = created.json()
        assert created_item["profit_margin_pct"] == 30.0

        ws_msg = ws.receive_json()
        assert ws_msg["type"] == "inventory_refresh"
        assert ws_msg["event"] == "item_added"
        assert ws_msg["product_name"] == "Organic Kashmiri Saffron Honey"
        assert "profit_margin_pct" not in ws_msg
        assert "cost_price" not in ws_msg

    # Verify newly added item appears on Customer feed immediately, without private margin
    feed_after = client.get("/api/customer/feed?radius=10&q=Saffron").json()
    assert any(i["name"] == "Organic Kashmiri Saffron Honey" for i in feed_after["items"])
    assert "profit_margin_pct" not in json.dumps(feed_after)

    # Customer places order -> updates Tab 1 & Tab 3
    product_id = feed_after["items"][0]["product_id"]
    order_res = client.post(
        "/api/orders",
        json={"items": [{"product_id": product_id, "quantity": 2}], "search_radius_km": 10.0},
        headers=headers,
    )
    assert order_res.status_code == 200
    order_id = order_res.json()["order_id"]

    # Tab 3: Orders visible and status updatable
    orders = client.get(f"/api/seller/orders?store_id={sharma_id}", headers=headers).json()
    assert any(o["order_id"] == order_id for o in orders)

    pack = client.patch(
        f"/api/seller/orders/{order_id}/status?store_id={sharma_id}",
        json={"status": "packed"},
        headers=headers,
    )
    assert pack.status_code == 200
    assert pack.json()["status"] == "packed"


def test_vercel_entrypoint_database_url_normalization_and_http_delta_events(client: TestClient):
    # 1. Verify root api/index.py exports the FastAPI app cleanly for Vercel
    repo_root = pathlib.Path(__file__).resolve().parents[2]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from api.index import app as vercel_app  # noqa: E402

    assert vercel_app is app

    # 2. Verify Postgres & Vercel /tmp SQLite URL normalization (incl. Neon channel_binding)
    pg = normalize_database_url(
        "postgres://user:pass@ep-cool.neon.tech/neondb?sslmode=require&channel_binding=require"
    )
    assert pg.startswith("postgresql+asyncpg://")
    assert "ssl=require" in pg
    assert "sslmode=" not in pg
    assert "channel_binding=" not in pg

    os.environ["VERCEL"] = "1"
    prev_db_url = os.environ.get("DATABASE_URL")
    try:
        assert normalize_database_url(None) == "sqlite+aiosqlite:////tmp/kirana_mart.db"
        assert normalize_database_url("") == "sqlite+aiosqlite:////tmp/kirana_mart.db"
        os.environ.pop("DATABASE_URL", None)
        assert Settings().database_url == "sqlite+aiosqlite:////tmp/kirana_mart.db"
        os.environ["DATABASE_URL"] = ""
        assert Settings().database_url == "sqlite+aiosqlite:////tmp/kirana_mart.db"
        os.environ["DATABASE_URL"] = "postgres://u:p@host/db?sslmode=require&channel_binding=require"
        s_pg = Settings()
        assert s_pg.database_url.startswith("postgresql+asyncpg://")
        assert "channel_binding=" not in s_pg.database_url
    finally:
        os.environ.pop("VERCEL", None)
        if prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db_url

    # 3. Verify HTTP delta event fallback + cross-worker index staleness detection
    auth_data = _login(client)
    headers = {"Authorization": f"Bearer {auth_data['access_token']}"}
    sharma_id = auth_data["dummy_verified_stores"][0]["id"]

    init_feed = client.get("/api/events/feed?since_id=0").json()
    since_id = init_feed["latest_id"]

    # Simulate another serverless worker adding inventory
    added = client.post(
        f"/api/seller/inventory?store_id={sharma_id}",
        json={
            "name": "Vercel Edge Filter Coffee 200g",
            "category": "Breakfast & Instant",
            "unit": "200 g",
            "price": 180,
            "cost_price": 126,
            "profit_margin_pct": 30.0,
            "quantity": 10,
        },
        headers=headers,
    )
    assert added.status_code == 200

    delta = client.get(f"/api/events/feed?since_id={since_id}").json()
    assert delta["latest_id"] > since_id
    assert any(ev["product_name"] == "Vercel Edge Filter Coffee 200g" for ev in delta["events"])
    assert "profit_margin_pct" not in json.dumps(delta)
    assert "cost_price" not in json.dumps(delta)

    # Force stale search_engine state (as if hitting a different serverless worker) and confirm auto-refresh
    search_engine.last_event_id = 0
    feed = client.get("/api/customer/feed?radius=10&q=Filter+Coffee").json()
    assert any(item["name"] == "Vercel Edge Filter Coffee 200g" for item in feed["items"])

