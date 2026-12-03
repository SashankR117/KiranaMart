from collections import defaultdict
from dataclasses import dataclass
from difflib import SequenceMatcher
import math
import re

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Product, Store, StoreInventory, SyncEvent
from app.schemas import CategorySummaryOut, CustomerFeedResponse, CustomerProductOut

CATEGORY_ORDER = [
    "Vegetables & Fruits",
    "Dairy & Bread",
    "Atta, Rice & Dal",
    "Snacks & Munchies",
    "Cold Drinks & Juices",
    "Breakfast & Instant",
    "Personal Care",
    "Household & Cleaning",
]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def compute_radius_eta_window(radius_km: float) -> str:
    """Slightly scales delivery window as search radius widens."""
    if radius_km <= 3:
        return "11-16 mins"
    if radius_km <= 5:
        return "15-21 mins"
    if radius_km <= 10:
        return "21-28 mins"
    return "27-37 mins"


def compute_store_eta(distance_km: float, radius_km: float) -> int:
    """Computes ETA minutes factoring distance and radius dispatch spread."""
    prep_minutes = 6
    travel_minutes = round(distance_km * 1.45)
    radius_buffer = 0 if radius_km <= 3 else (2 if radius_km <= 5 else (4 if radius_km <= 10 else 6))
    return max(9, prep_minutes + travel_minutes + radius_buffer)


@dataclass
class IndexedDocument:
    product_id: str
    name: str
    category: str
    brand: str
    unit: str
    image_url: str
    mrp: float
    is_sponsored: bool
    sponsor_badge: str | None
    store_id: str
    store_name: str
    store_lat: float
    store_lng: float
    price: float
    quantity: int
    tokens: list[str]


class KiranaSearchEngine:
    """
    Elasticsearch-style BM25 + fuzzy + geospatial reshuffling engine.
    Indexed documents mirror ES mappings and explicitly exclude private seller margins.
    """

    def __init__(self) -> None:
        self.docs: list[IndexedDocument] = []
        self.idf: dict[str, float] = {}
        self.avg_doc_len: float = 1.0
        self.last_event_id: int = -1

    @staticmethod
    def tokenize(text: str) -> list[str]:
        return re.findall(r"[a-z0-9]+", text.lower())

    async def ensure_fresh(self, db: AsyncSession) -> None:
        """Rebuilds search index if empty or if another serverless worker recorded newer events."""
        latest_id = (await db.execute(select(func.max(SyncEvent.id)))).scalar() or 0
        if not self.docs or latest_id > self.last_event_id:
            await self.rebuild_index(db, latest_event_id=latest_id)

    async def rebuild_index(self, db: AsyncSession, latest_event_id: int | None = None) -> int:
        if latest_event_id is None:
            latest_id = (await db.execute(select(func.max(SyncEvent.id)))).scalar() or 0
        else:
            latest_id = latest_event_id
        stmt = (
            select(StoreInventory, Product, Store)
            .join(Product, StoreInventory.product_id == Product.id)
            .join(Store, StoreInventory.store_id == Store.id)
            .where(
                Store.is_active == True,
                Store.verification_status == "verified",
                StoreInventory.is_available == True,
                StoreInventory.quantity > 0,
            )
        )
        rows = (await db.execute(stmt)).all()
        docs: list[IndexedDocument] = []
        df: dict[str, int] = defaultdict(int)

        for inv, prod, store in rows:
            searchable = f"{prod.name} {prod.category} {prod.brand} {prod.unit} {store.name}"
            tokens = self.tokenize(searchable)
            for t in set(tokens):
                df[t] += 1
            docs.append(
                IndexedDocument(
                    product_id=prod.id,
                    name=prod.name,
                    category=prod.category,
                    brand=prod.brand,
                    unit=prod.unit,
                    image_url=prod.image_url,
                    mrp=prod.mrp or inv.price,
                    is_sponsored=prod.is_sponsored,
                    sponsor_badge=prod.sponsor_badge,
                    store_id=store.id,
                    store_name=store.name,
                    store_lat=store.lat,
                    store_lng=store.lng,
                    price=inv.price,
                    quantity=inv.quantity,
                    tokens=tokens,
                )
            )

        n = max(1, len(docs))
        self.idf = {
            token: math.log(1 + (n - freq + 0.5) / (freq + 0.5))
            for token, freq in df.items()
        }
        self.avg_doc_len = sum(len(d.tokens) for d in docs) / n if docs else 1.0
        self.docs = docs
        self.last_event_id = latest_id
        return len(docs)

    def _bm25_and_fuzzy_score(self, doc: IndexedDocument, query_tokens: list[str], raw_query: str) -> float:
        if not query_tokens:
            return 1.0

        k1 = 1.5
        b = 0.75
        dl = max(1, len(doc.tokens))
        tf: dict[str, int] = defaultdict(int)
        for tok in doc.tokens:
            tf[tok] += 1

        score = 0.0
        for q_tok in query_tokens:
            if q_tok in tf:
                idf = self.idf.get(q_tok, 1.0)
                f = tf[q_tok]
                score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (dl / self.avg_doc_len))))
            else:
                # Prefix or fuzzy match (typo tolerance like Elasticsearch fuzziness: AUTO)
                best_partial = 0.0
                for d_tok in set(doc.tokens):
                    if d_tok.startswith(q_tok):
                        best_partial = max(best_partial, 0.85)
                    elif len(q_tok) >= 3:
                        ratio = SequenceMatcher(None, q_tok, d_tok).ratio()
                        if ratio >= 0.75:
                            best_partial = max(best_partial, ratio * 0.7)
                score += best_partial * self.idf.get(q_tok, 1.2)

        # Name phrase boost
        if raw_query.strip().lower() in doc.name.lower():
            score += 2.5

        return score

    def query_feed(
        self,
        lat: float,
        lng: float,
        radius_km: float = 10.0,
        q: str = "",
        category: str | None = None,
    ) -> CustomerFeedResponse:
        query_tokens = self.tokenize(q)

        # 1. Geo-filter candidate offers within selected radius
        nearby_offers: list[tuple[IndexedDocument, float, int]] = []
        nearby_stores: set[str] = set()

        for doc in self.docs:
            dist = haversine_km(lat, lng, doc.store_lat, doc.store_lng)
            if dist <= radius_km:
                nearby_stores.add(doc.store_id)
                eta = compute_store_eta(dist, radius_km)
                nearby_offers.append((doc, dist, eta))

        # 2. Aggregate per product across all nearby stores
        grouped: dict[str, list[tuple[IndexedDocument, float, int]]] = defaultdict(list)
        for offer in nearby_offers:
            grouped[offer[0].product_id].append(offer)

        all_aggregated: list[CustomerProductOut] = []
        category_stats: dict[str, dict] = {}

        for product_id, offers in grouped.items():
            # Choose best offer & fastest store within radius
            cheapest = min(offers, key=lambda o: (o[0].price, o[1]))
            fastest = min(offers, key=lambda o: (o[2], o[1]))
            sample_doc = cheapest[0]

            mrp = max(sample_doc.mrp, cheapest[0].price)
            discount_pct = max(0, round(((mrp - cheapest[0].price) / mrp) * 100)) if mrp > 0 else 0
            total_stock = sum(o[0].quantity for o in offers)

            # Calculate ES-style relevance + radius reshuffle score
            text_score = self._bm25_and_fuzzy_score(sample_doc, query_tokens, q)
            if query_tokens and text_score < 0.35:
                continue

            # Dynamic reshuffling by radius: wider radii boost deeper multi-store stock & savings;
            # tighter radii heavily reward immediate store proximity.
            proximity_weight = 1.6 if radius_km <= 5 else 1.0
            savings_weight = 0.04 if radius_km >= 10 else 0.02
            reshuffle_score = round(
                text_score * 3.0
                + len(offers) * 0.65
                + discount_pct * savings_weight
                - (fastest[1] * 0.14 * proximity_weight),
                3,
            )

            # Track category summary across ALL in-radius items (before category filter)
            cat_entry = category_stats.setdefault(
                sample_doc.category,
                {
                    "count": 0,
                    "min_eta": fastest[2],
                    "preview_image": sample_doc.image_url,
                },
            )
            cat_entry["count"] += 1
            cat_entry["min_eta"] = min(cat_entry["min_eta"], fastest[2])

            all_aggregated.append(
                CustomerProductOut(
                    product_id=product_id,
                    name=sample_doc.name,
                    category=sample_doc.category,
                    brand=sample_doc.brand,
                    unit=sample_doc.unit,
                    image_url=sample_doc.image_url,
                    mrp=round(mrp, 2),
                    best_price=round(cheapest[0].price, 2),
                    discount_pct=discount_pct,
                    store_count=len({o[0].store_id for o in offers}),
                    fastest_store_id=fastest[0].store_id,
                    fastest_store_name=fastest[0].store_name,
                    fastest_distance_km=fastest[1],
                    eta_minutes=fastest[2],
                    total_stock=total_stock,
                    is_sponsored=sample_doc.is_sponsored,
                    sponsor_badge=sample_doc.sponsor_badge,
                    relevance_score=reshuffle_score,
                )
            )

        # Build sorted categories
        cat_order_map = {name: idx for idx, name in enumerate(CATEGORY_ORDER)}
        categories = [
            CategorySummaryOut(
                name=cat_name,
                slug=slugify(cat_name),
                item_count=info["count"],
                min_eta_minutes=info["min_eta"],
                preview_image=info["preview_image"],
            )
            for cat_name, info in sorted(
                category_stats.items(),
                key=lambda kv: (cat_order_map.get(kv[0], 99), kv[0]),
            )
        ]

        # Apply optional category filter to main items list
        filtered_items = [
            item
            for item in all_aggregated
            if not category or item.category.lower() == category.lower() or slugify(item.category) == slugify(category)
        ]
        filtered_items.sort(key=lambda x: (-x.relevance_score, x.eta_minutes, x.best_price))

        # Separate bottom sponsored / promoted tail
        sponsored = [
            item
            for item in all_aggregated
            if item.is_sponsored and (not category or item.category.lower() == category.lower())
        ]
        if not sponsored:
            sponsored = [item for item in all_aggregated if item.is_sponsored]
        sponsored.sort(key=lambda x: (-x.discount_pct, x.eta_minutes))

        regular_items = [item for item in filtered_items if not item.is_sponsored]
        if not regular_items and sponsored:
            regular_items = filtered_items

        eta_window = compute_radius_eta_window(radius_km)
        note = (
            f"Reshuffled {len(all_aggregated)} products across {len(nearby_stores)} kirana stores "
            f"within {int(radius_km)} km (ETA {eta_window})"
        )

        return CustomerFeedResponse(
            radius_km=radius_km,
            eta_window=eta_window,
            nearby_store_count=len(nearby_stores),
            total_items=len(filtered_items),
            reshuffle_seed_note=note,
            categories=categories,
            items=regular_items,
            sponsored_items=sponsored,
        )


search_engine = KiranaSearchEngine()
