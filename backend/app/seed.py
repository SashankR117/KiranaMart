from datetime import datetime, timedelta, timezone
import uuid
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Order, OrderItem, Product, Store, StoreInventory, StoreTransaction, User


def _det_uuid(key: str) -> str:
    """Deterministic UUID so seeded users/stores/products match across ephemeral serverless workers."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"kiranamart:{key}"))


async def seed_initial_data(db: AsyncSession) -> None:
    """Populates realistic concentric Kirana stores, categorized catalog, sponsored items, and ledger history."""
    existing_store = (await db.execute(select(Store).limit(1))).scalar_one_or_none()
    if existing_store:
        return
    try:
        await _run_seed(db)
    except IntegrityError:
        # Concurrent cold-start worker already seeded Postgres
        await db.rollback()


async def _run_seed(db: AsyncSession) -> None:

    now = datetime.now(timezone.utc)

    # Default demo user
    demo_user = User(
        id=_det_uuid("user:+919876543210"),
        phone="+919876543210",
        name="Aarav Sharma",
        phone_verified=True,
        last_role="customer",
    )
    db.add(demo_user)

    # 5 verified Kirana stores at concentric distances from Indiranagar (12.9716, 77.5946)
    stores_spec = [
        {
            "key": "sharma",
            "name": "Sharma General Store",
            "address": "12th Main Rd, HAL 2nd Stage, Indiranagar, Bengaluru",
            "locality": "Indiranagar (~1.2 km)",
            "lat": 12.9795,
            "lng": 77.6020,  # ~1.2 km
            "verifiable_store_number": "KM-VER-2026-014",
            "verifiable_store_id": "STR-BLR-014",
            "image_url": "/stores/store_sharma.png",
            "rating": 4.9,
        },
        {
            "key": "lakshmi",
            "name": "Lakshmi Supermart",
            "address": "80 Feet Rd, Indira Nagar, Bengaluru",
            "locality": "Domlur Border (~2.4 km)",
            "lat": 12.9570,
            "lng": 77.6110,  # ~2.4 km
            "verifiable_store_number": "KM-VER-2026-021",
            "verifiable_store_id": "STR-BLR-021",
            "image_url": "/stores/store_lakshmi.png",
            "rating": 4.7,
        },
        {
            "key": "balaji",
            "name": "Balaji Kirana & Provisions",
            "address": "1st Block, Koramangala, Bengaluru",
            "locality": "Koramangala (~4.3 km)",
            "lat": 12.9350,
            "lng": 77.6080,  # ~4.3 km (unlocked at 5km+)
            "verifiable_store_number": "KM-VER-2026-037",
            "verifiable_store_id": "STR-BLR-037",
            "image_url": "/stores/store_balaji.png",
            "rating": 4.6,
        },
        {
            "key": "venkateshwara",
            "name": "Sri Venkateshwara Wholesale Kirana",
            "address": "Banaswadi Main Rd, Bengaluru",
            "locality": "Banaswadi (~8.2 km)",
            "lat": 13.0250,
            "lng": 77.6480,  # ~8.3 km (unlocked at 10km+)
            "verifiable_store_number": "KM-VER-2026-052",
            "verifiable_store_id": "STR-BLR-052",
            "image_url": "/stores/store_venkateshwara.png",
            "rating": 4.8,
        },
        {
            "key": "metrofresh",
            "name": "Metro Fresh Organic Kirana Hub",
            "address": "Whitefield Main Rd, Bengaluru",
            "locality": "Whitefield (~12.6 km)",
            "lat": 12.9720,
            "lng": 77.7105,  # ~12.6 km (unlocked at 15km)
            "verifiable_store_number": "KM-VER-2026-088",
            "verifiable_store_id": "STR-BLR-088",
            "image_url": "/stores/store_metrofresh.png",
            "rating": 4.9,
        },
    ]

    stores: dict[str, Store] = {}
    for spec in stores_spec:
        store = Store(
            id=_det_uuid(f"store:{spec['key']}"),
            owner_phone="+919876543210",
            name=spec["name"],
            address=spec["address"],
            locality=spec["locality"],
            lat=spec["lat"],
            lng=spec["lng"],
            verifiable_store_number=spec["verifiable_store_number"],
            verifiable_store_id=spec["verifiable_store_id"],
            verification_status="verified",
            image_url=spec["image_url"],
            rating=spec["rating"],
        )
        db.add(store)
        stores[spec["key"]] = store

    await db.flush()

    # Catalog items mapped across concentric stores so radius changes clearly reshuffle & unlock stock/prices
    products_spec = [
        # Vegetables & Fruits
        ("Farm Fresh Cavendish Bananas", "Vegetables & Fruits", "FarmFresh", "500 g", "/products/bananas.png", 45, False, None,
         [("sharma", 36, 26, 28), ("lakshmi", 38, 28, 18), ("balaji", 34, 24, 35)]),
        ("Desi Hybrid Tomatoes", "Vegetables & Fruits", "Local Farm", "500 g", "/products/tomatoes.png", 38, False, None,
         [("sharma", 28, 20, 40), ("lakshmi", 29, 21, 25)]),
        ("Red Nashik Onions", "Vegetables & Fruits", "Local Farm", "1 kg", "/products/onions.png", 55, False, None,
         [("sharma", 44, 33, 30), ("balaji", 41, 31, 45), ("venkateshwara", 38, 29, 80)]),

        # Dairy & Bread
        ("Amul Taaza Toned Milk", "Dairy & Bread", "Amul", "1 L", "/products/milk.png", 57, False, None,
         [("sharma", 54, 46, 24), ("lakshmi", 55, 47, 30), ("balaji", 53, 45, 40)]),
        ("Nandini GoodLife Cow Milk", "Dairy & Bread", "Nandini", "500 ml", "/products/milk_pouch.png", 34, False, None,
         [("sharma", 31, 25, 36), ("venkateshwara", 29, 24, 50)]),
        ("Mother Dairy Classic Curd", "Dairy & Bread", "Mother Dairy", "400 g", "/products/curd.png", 50, False, None,
         [("sharma", 45, 36, 18), ("lakshmi", 46, 37, 22)]),
        ("Milky Mist Fresh Paneer", "Dairy & Bread", "Milky Mist", "200 g", "/products/paneer.png", 95, False, None,
         [("sharma", 88, 70, 14), ("balaji", 85, 68, 20)]),
        ("Harvest Gold White Bread", "Dairy & Bread", "Harvest Gold", "400 g", "/products/bread.png", 45, False, None,
         [("sharma", 40, 31, 12), ("lakshmi", 42, 33, 15)]),

        # Atta, Rice & Dal
        ("Aashirvaad Superior MP Atta", "Atta, Rice & Dal", "Aashirvaad", "5 kg", "/products/atta.png", 285, False, None,
         [("sharma", 248, 205, 18), ("balaji", 242, 200, 22), ("venkateshwara", 232, 194, 45)]),
        ("India Gate Basmati Rice", "Atta, Rice & Dal", "India Gate", "5 kg", "/products/rice.png", 580, False, None,
         [("lakshmi", 510, 430, 16), ("venkateshwara", 485, 412, 35)]),
        ("Organic Unpolished Toor Dal", "Atta, Rice & Dal", "Tata Sampann", "1 kg", "/products/dal.png", 185, False, None,
         [("sharma", 162, 130, 25), ("venkateshwara", 154, 124, 40)]),

        # Snacks & Munchies
        ("Haldiram's Bhujia Sev", "Snacks & Munchies", "Haldiram", "200 g", "/products/bhujia.png", 60, False, None,
         [("sharma", 55, 42, 22), ("lakshmi", 54, 42, 19)]),
        ("Lay's India's Magic Masala", "Snacks & Munchies", "Lay's", "50 g", "/products/chips.png", 20, False, None,
         [("sharma", 19, 15, 45), ("balaji", 18, 14, 60)]),
        ("Roasted Himalayan Makhana", "Snacks & Munchies", "Farmley", "90 g", "/products/makhana.png", 145, False, None,
         [("balaji", 125, 95, 16), ("metrofresh", 118, 90, 28)]),

        # Cold Drinks & Juices
        ("Tender Coconut Water", "Cold Drinks & Juices", "Raw Pressery", "200 ml", "/products/coconut.png", 65, False, None,
         [("sharma", 56, 42, 20), ("lakshmi", 58, 44, 15)]),
        ("Paper Boat Aamras Mango", "Cold Drinks & Juices", "Paper Boat", "250 ml", "/products/juice.png", 35, False, None,
         [("lakshmi", 30, 23, 30), ("balaji", 29, 22, 42)]),

        # Breakfast & Instant
        ("Kellogg's Rolled Oats", "Breakfast & Instant", "Kellogg's", "500 g", "/products/oats.png", 120, False, None,
         [("sharma", 104, 82, 15), ("venkateshwara", 99, 78, 28)]),
        ("Fresh Farm Brown Eggs", "Breakfast & Instant", "Keggs", "6 pcs", "/products/eggs.png", 72, False, None,
         [("sharma", 62, 48, 18), ("balaji", 60, 46, 24)]),

        # Personal Care
        ("Dettol Liquid Handwash", "Personal Care", "Dettol", "200 ml", "/products/handwash.png", 99, False, None,
         [("sharma", 89, 71, 16), ("lakshmi", 87, 70, 20)]),
        ("Dove Cream Beauty Bar (3 Pack)", "Personal Care", "Dove", "3 × 100 g", "/products/soap.png", 195, False, None,
         [("balaji", 168, 138, 18), ("venkateshwara", 162, 134, 30)]),

        # Household & Cleaning
        ("Surf Excel Easy Wash", "Household & Cleaning", "Surf Excel", "1 kg", "/products/detergent.png", 155, False, None,
         [("sharma", 136, 110, 22), ("venkateshwara", 129, 105, 50)]),
        ("Vim Dishwash Lemon Gel", "Household & Cleaning", "Vim", "500 ml", "/products/dishwash.png", 115, False, None,
         [("lakshmi", 99, 78, 24), ("balaji", 96, 76, 30)]),

        # Sponsored / Promoted Tail Items
        ("Epigamia Greek Yogurt Duo", "Dairy & Bread", "Epigamia", "2 × 90 g", "/products/yogurt.png", 120, True, "B2G1 FREE",
         [("sharma", 90, 68, 14), ("lakshmi", 88, 67, 16)]),
        ("Sleepy Owl Cold Brew Cans", "Cold Drinks & Juices", "Sleepy Owl", "2 × 250 ml", "/products/coldbrew.png", 220, True, "FLAT 25% OFF",
         [("sharma", 165, 124, 12), ("balaji", 159, 120, 20)]),
        ("Country Delight Pure A2 Ghee", "Dairy & Bread", "Country Delight", "500 ml", "/products/ghee.png", 565, True, "SPONSORED DEAL",
         [("balaji", 480, 390, 10), ("venkateshwara", 465, 380, 18)]),
        ("Artisanal Millet Energy Granola", "Breakfast & Instant", "True Elements", "400 g", "/products/granola.png", 349, True, "PROMOTED PICK",
         [("metrofresh", 279, 210, 22), ("sharma", 289, 218, 9)]),
    ]

    product_objs: dict[str, Product] = {}
    for name, category, brand, unit, image_url, mrp, is_sponsored, sponsor_badge, store_offers in products_spec:
        prod = Product(
            id=_det_uuid(f"product:{name}"),
            name=name,
            category=category,
            brand=brand,
            unit=unit,
            image_url=image_url,
            mrp=mrp,
            is_sponsored=is_sponsored,
            sponsor_badge=sponsor_badge,
        )
        db.add(prod)
        await db.flush()
        product_objs[name] = prod

        for store_key, sell_price, cost_price, qty in store_offers:
            margin_pct = round(((sell_price - cost_price) / sell_price) * 100, 1)
            inv = StoreInventory(
                store_id=stores[store_key].id,
                product_id=prod.id,
                price=sell_price,
                cost_price=cost_price,
                profit_margin_pct=margin_pct,
                quantity=qty,
                low_stock_threshold=5,
                is_available=True,
            )
            db.add(inv)

    # Seed realistic Today + Past Orders & Store Transactions for Sharma General Store
    sharma = stores["sharma"]
    seeded_orders = [
        # Today's transactions
        ("KM-8942", now - timedelta(minutes=14), "delivered",
         [("Amul Taaza Toned Milk", 2, 54, 46), ("Harvest Gold White Bread", 1, 40, 31), ("Mother Dairy Classic Curd", 2, 45, 36)]),
        ("KM-8938", now - timedelta(minutes=42), "dispatched",
         [("Aashirvaad Superior MP Atta", 2, 248, 205), ("Haldiram's Bhujia Sev", 2, 55, 42)]),
        ("KM-8931", now - timedelta(hours=2), "packed",
         [("Milky Mist Fresh Paneer", 2, 88, 70), ("Desi Hybrid Tomatoes", 1, 28, 20)]),
        ("KM-8927", now - timedelta(hours=3, minutes=20), "confirmed",
         [("Epigamia Greek Yogurt Duo", 2, 90, 68), ("Fresh Farm Brown Eggs", 1, 62, 48)]),

        # Past transactions (yesterday and earlier)
        ("KM-8910", now - timedelta(days=1, hours=2), "delivered",
         [("Surf Excel Easy Wash", 3, 136, 110), ("Organic Unpolished Toor Dal", 2, 162, 130)]),
        ("KM-8894", now - timedelta(days=1, hours=6), "delivered",
         [("Aashirvaad Superior MP Atta", 3, 248, 205), ("Amul Taaza Toned Milk", 4, 54, 46)]),
        ("KM-8872", now - timedelta(days=2, hours=4), "delivered",
         [("Sleepy Owl Cold Brew Cans", 2, 165, 124), ("Dettol Liquid Handwash", 2, 89, 71)]),
    ]

    for code, created_ts, status, lines in seeded_orders:
        subtotal = sum(qty * price for _, qty, price, _ in lines)
        delivery_fee = 20.0
        platform_fee = round(subtotal * 0.02, 2)
        total = round(subtotal + delivery_fee + platform_fee, 2)
        order = Order(
            order_code=code,
            customer_phone="+919900112233",
            delivery_address="100 Feet Rd, Indiranagar, Bengaluru",
            delivery_lat=12.9716,
            delivery_lng=77.5946,
            search_radius_km=10.0,
            status=status,
            subtotal=subtotal,
            delivery_fee=delivery_fee,
            platform_fee=platform_fee,
            total=total,
            eta_minutes=22,
            created_at=created_ts,
        )
        db.add(order)
        await db.flush()

        total_profit = 0.0
        total_items = 0
        summary_parts: list[str] = []
        for pname, qty, unit_price, unit_cost in lines:
            prod = product_objs[pname]
            line_total = round(qty * unit_price, 2)
            profit_snap = round((unit_price - unit_cost) * qty, 2)
            total_profit += profit_snap
            total_items += qty
            summary_parts.append(f"{pname} × {qty}")
            db.add(
                OrderItem(
                    order_id=order.id,
                    store_id=sharma.id,
                    product_id=prod.id,
                    product_name=pname,
                    quantity=qty,
                    unit_price=unit_price,
                    cost_price_snapshot=unit_cost,
                    profit_snapshot=profit_snap,
                    line_total=line_total,
                )
            )

        commission = round(subtotal * 0.08, 2)
        net_payout = round(subtotal - commission, 2)
        db.add(
            StoreTransaction(
                store_id=sharma.id,
                order_id=order.id,
                order_code=code,
                items_summary=", ".join(summary_parts),
                item_count=total_items,
                gross_amount=round(subtotal, 2),
                commission_amount=commission,
                net_payout=net_payout,
                realized_profit=round(total_profit, 2),
                settlement_status="transferred" if status == "delivered" else "pending",
                created_at=created_ts,
            )
        )

    await db.commit()
