"""API 整合測試。"""

import re

import pytest

RUSH_MSG = "軟硬結合板因製程固定，不接受急件。"


def quote_payload(**overrides):
    payload = {
        "customer_tier": "REGULAR",
        "product_type": "DOUBLE_SIDED",
        "quantity": 600,
        "is_rush": True,
        "delivery_region": "TAIWAN",
    }
    payload.update(overrides)
    return payload


def create(client, **overrides):
    resp = client.post("/api/quotes", json=quote_payload(**overrides))
    assert resp.status_code == 201, resp.text
    return resp.json()


# ---------------------------------------------------------------------------
# 選項
# ---------------------------------------------------------------------------


def test_options_labels_match_pdf(client):
    data = client.get("/api/options").json()

    def labels(key):
        return {o["value"]: o["label"] for o in data[key]}

    assert labels("customer_tiers") == {"VIP": "VIP", "REGULAR": "一般", "NEW": "新客戶"}
    assert labels("product_types") == {
        "HIGH_END_MULTILAYER": "高階多層板",
        "DOUBLE_SIDED": "一般雙面板",
        "RIGID_FLEX": "軟硬結合板",
    }
    assert labels("delivery_regions") == {"TAIWAN": "台灣本島", "OVERSEAS_AIR": "海外空運"}
    assert labels("statuses") == {"PENDING": "待審核", "APPROVED": "已核准", "REJECTED": "已退回"}
    assert {o["value"]: o["rush_allowed"] for o in data["product_types"]}["RIGID_FLEX"] is False
    assert data["rush_not_allowed_message"] == RUSH_MSG


# ---------------------------------------------------------------------------
# 試算
# ---------------------------------------------------------------------------


def test_preview_returns_breakdown(client):
    resp = client.post("/api/quotes/preview", json=quote_payload())

    assert resp.status_code == 200
    assert resp.json() == {
        "base_unit_price": 200.0,
        "discount_rate": 0.92,
        "unit_price": 184.0,
        "subtotal": 110400.0,
        "rush_surcharge": 22080.0,
        "total_amount": 132480,
        "lead_time_days": 5,
    }


def test_preview_does_not_persist(client):
    client.post("/api/quotes/preview", json=quote_payload())
    assert client.get("/api/quotes").json()["total"] == 0


# ---------------------------------------------------------------------------
# 驗收案例 11：軟硬結合板 + 急件 → HTTP 400
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/api/quotes/preview", "/api/quotes"])
@pytest.mark.parametrize("region", ["TAIWAN", "OVERSEAS_AIR"])
def test_case_11_rigid_flex_rush_rejected(client, path, region):
    resp = client.post(
        path, json=quote_payload(product_type="RIGID_FLEX", is_rush=True, quantity=100, delivery_region=region)
    )

    assert resp.status_code == 400
    assert resp.json() == {"detail": {"code": "RUSH_NOT_ALLOWED", "message": RUSH_MSG}}


def test_case_11_nothing_saved(client):
    client.post("/api/quotes", json=quote_payload(product_type="RIGID_FLEX", is_rush=True))
    assert client.get("/api/quotes").json()["total"] == 0


# ---------------------------------------------------------------------------
# 驗收案例 12：數量非正整數 → HTTP 422
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/api/quotes/preview", "/api/quotes"])
@pytest.mark.parametrize("quantity", [0, -1, -500, 1.5, 0.5, "100", "abc", None, True])
def test_case_12_invalid_quantity_returns_422(client, path, quantity):
    resp = client.post(path, json=quote_payload(quantity=quantity))
    assert resp.status_code == 422


@pytest.mark.parametrize(
    "overrides",
    [
        {"product_type": "UNKNOWN"},
        {"customer_tier": "GOLD"},
        {"delivery_region": "MARS"},
        {"is_rush": "yes"},
    ],
)
def test_invalid_options_return_422(client, overrides):
    assert client.post("/api/quotes/preview", json=quote_payload(**overrides)).status_code == 422


@pytest.mark.parametrize("path", ["/api/quotes/preview", "/api/quotes"])
@pytest.mark.parametrize("field", ["customer_tier", "product_type", "quantity", "is_rush", "delivery_region"])
def test_missing_field_returns_422(client, path, field):
    payload = quote_payload()
    del payload[field]
    assert client.post(path, json=payload).status_code == 422


def test_invalid_input_not_saved(client):
    client.post("/api/quotes", json=quote_payload(quantity=0))
    client.post("/api/quotes", json=quote_payload(product_type="UNKNOWN"))
    assert client.get("/api/quotes").json()["total"] == 0


# ---------------------------------------------------------------------------
# 建立與查詢
# ---------------------------------------------------------------------------


def test_create_then_get(client):
    created = create(client)

    assert re.fullmatch(r"Q-\d{8}-\d{4,}", created["quote_no"])
    assert created["quote_no"].endswith(f"-{created['id']:04d}")
    assert created["status"] == "PENDING"
    assert created["total_amount"] == 132480
    assert created["lead_time_days"] == 5
    assert created["review_note"] is None

    fetched = client.get(f"/api/quotes/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json() == created


def test_quote_no_date_matches_created_at(client):
    created = create(client)
    date_part = created["created_at"][:10].replace("-", "")
    assert created["quote_no"] == f"Q-{date_part}-{created['id']:04d}"


def test_create_ignores_client_calculated_fields(client):
    created = create(client, total_amount=1, unit_price=1, lead_time_days=1, status="APPROVED")

    assert created["total_amount"] == 132480
    assert created["unit_price"] == 184.0
    assert created["lead_time_days"] == 5
    assert created["status"] == "PENDING"


def test_quote_numbers_are_unique(client):
    numbers = {create(client)["quote_no"] for _ in range(5)}
    assert len(numbers) == 5


def test_get_not_found(client):
    resp = client.get("/api/quotes/99999")
    assert resp.status_code == 404
    assert resp.json()["detail"]["code"] == "QUOTE_NOT_FOUND"


# ---------------------------------------------------------------------------
# 列表、篩選、分頁
# ---------------------------------------------------------------------------


def test_list_filter_by_status(client):
    q1 = create(client)
    q2 = create(client, product_type="HIGH_END_MULTILAYER", quantity=1200, is_rush=False)
    q3 = create(client, quantity=10)
    client.patch(f"/api/quotes/{q1['id']}/status", json={"status": "APPROVED"})
    client.patch(f"/api/quotes/{q2['id']}/status", json={"status": "REJECTED", "review_note": "數量需確認"})

    def ids(status=None):
        params = {"status": status} if status else {}
        return [q["id"] for q in client.get("/api/quotes", params=params).json()["items"]]

    assert ids("APPROVED") == [q1["id"]]
    assert ids("REJECTED") == [q2["id"]]
    assert ids("PENDING") == [q3["id"]]
    # 依建立時間倒序（同秒時以 id 倒序）
    assert ids() == [q3["id"], q2["id"], q1["id"]]


def test_list_pagination(client):
    created_ids = [create(client, quantity=i)["id"] for i in range(1, 8)]

    page1 = client.get("/api/quotes", params={"page": 1, "page_size": 3}).json()
    page3 = client.get("/api/quotes", params={"page": 3, "page_size": 3}).json()

    assert page1["total"] == 7
    assert page1["page"] == 1
    assert page1["page_size"] == 3
    assert [q["id"] for q in page1["items"]] == created_ids[::-1][:3]
    assert [q["id"] for q in page3["items"]] == [created_ids[0]]


@pytest.mark.parametrize(
    "params", [{"status": "UNKNOWN"}, {"page": 0}, {"page_size": 0}, {"page_size": 101}]
)
def test_list_invalid_params(client, params):
    assert client.get("/api/quotes", params=params).status_code == 422


# ---------------------------------------------------------------------------
# 審核
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("target", ["APPROVED", "REJECTED"])
def test_review_pending_quote(client, target):
    quote = create(client)

    resp = client.patch(f"/api/quotes/{quote['id']}/status", json={"status": target, "review_note": "  OK  "})

    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == target
    assert body["review_note"] == "OK"
    assert body["reviewed_at"] is not None
    # 審核不改變計算快照
    assert body["total_amount"] == quote["total_amount"]


@pytest.mark.parametrize(
    "first, second",
    [
        ("APPROVED", "REJECTED"),
        ("REJECTED", "APPROVED"),
        ("APPROVED", "APPROVED"),
        ("APPROVED", "PENDING"),
        ("REJECTED", "REJECTED"),
        ("REJECTED", "PENDING"),
    ],
)
def test_invalid_status_transition(client, first, second):
    quote = create(client)
    client.patch(f"/api/quotes/{quote['id']}/status", json={"status": first})

    resp = client.patch(f"/api/quotes/{quote['id']}/status", json={"status": second})

    assert resp.status_code == 400
    assert resp.json()["detail"]["code"] == "INVALID_STATUS_TRANSITION"
    assert client.get(f"/api/quotes/{quote['id']}").json()["status"] == first


def test_pending_to_pending_is_invalid(client):
    quote = create(client)
    resp = client.patch(f"/api/quotes/{quote['id']}/status", json={"status": "PENDING"})
    assert resp.status_code == 400
    assert resp.json()["detail"]["code"] == "INVALID_STATUS_TRANSITION"


def test_review_not_found(client):
    resp = client.patch("/api/quotes/99999/status", json={"status": "APPROVED"})
    assert resp.status_code == 404
    assert resp.json()["detail"]["code"] == "QUOTE_NOT_FOUND"


def test_review_note_too_long(client):
    quote = create(client)
    resp = client.patch(f"/api/quotes/{quote['id']}/status", json={"status": "APPROVED", "review_note": "x" * 256})
    assert resp.status_code == 422
