import hashlib
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_utils import create_access_token, get_current_user
from app.config import settings
from app.database import get_db
from app.models import Store, User
from app.schemas import (
    SendOtpRequest,
    StoreSummary,
    UserOut,
    VerifyOtpRequest,
    VerifyOtpResponse,
    VerifyStoreAddressRequest,
    VerifyStoreAddressResponse,
)

router = APIRouter(prefix="/api", tags=["auth-and-stores"])


def _to_store_summary(store: Store) -> StoreSummary:
    return StoreSummary(
        id=store.id,
        name=store.name,
        address=store.address,
        locality=store.locality,
        lat=store.lat,
        lng=store.lng,
        verifiable_store_number=store.verifiable_store_number,
        verifiable_store_id=store.verifiable_store_id,
        verification_status=store.verification_status,
        image_url=store.image_url or "/stores/store_sharma.png",
        rating=store.rating,
    )


@router.post("/auth/send-otp")
async def send_otp(payload: SendOtpRequest) -> dict:
    return {
        "status": "otp_sent",
        "phone": payload.phone,
        "dev_otp_hint": "1234",
        "message": f"OTP sent to {payload.phone}. Use 1234 for MVP login.",
    }


@router.post("/auth/verify-otp", response_model=VerifyOtpResponse)
async def verify_otp(payload: VerifyOtpRequest, db: AsyncSession = Depends(get_db)) -> VerifyOtpResponse:
    phone = payload.phone.strip()
    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if not user:
        user = User(
            phone=phone,
            name=payload.name or "Kirana User",
            phone_verified=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

    stores = (
        await db.execute(
            select(Store)
            .where(Store.verification_status == "verified", Store.is_active == True)
            .order_by(Store.created_at.asc())
        )
    ).scalars().all()

    token = create_access_token(user_id=user.id, phone=user.phone)
    return VerifyOtpResponse(
        access_token=token,
        user=UserOut(
            id=user.id,
            phone=user.phone,
            name=user.name,
            phone_verified=user.phone_verified,
        ),
        roles=["customer", "seller"],
        dummy_verified_stores=[_to_store_summary(s) for s in stores],
    )


@router.post("/stores/verify-address", response_model=VerifyStoreAddressResponse)
async def verify_store_address(
    payload: VerifyStoreAddressRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VerifyStoreAddressResponse:
    """
    Dummy Head-Office store validation flow for MVP:
    - Select an existing Head-Office verified dummy store, OR
    - Submit a store name + address to immediately receive a verifiable Store Number & Store ID.
    """
    if payload.store_id:
        store = (await db.execute(select(Store).where(Store.id == payload.store_id))).scalar_one_or_none()
        if not store:
            raise HTTPException(status_code=404, detail="Selected store not found")
        return VerifyStoreAddressResponse(
            store=_to_store_summary(store),
            head_office_message=f"Head Office verified {store.name} ({store.verifiable_store_id}).",
        )

    if not payload.store_name or not payload.address:
        raise HTTPException(
            status_code=400,
            detail="Provide store_id to select a dummy verified store, or store_name and address for HO verification.",
        )

    digest = hashlib.sha1(f"{payload.store_name}:{payload.address}".encode()).hexdigest().upper()
    suffix = str(int(digest[:4], 16) % 900 + 100)
    store_number = f"KM-VER-2026-{suffix}"
    store_code = f"STR-BLR-{suffix}"

    # Avoid unique collision if re-submitted
    existing = (
        await db.execute(select(Store).where(Store.verifiable_store_id == store_code))
    ).scalar_one_or_none()
    if existing:
        return VerifyStoreAddressResponse(
            store=_to_store_summary(existing),
            head_office_message=f"Head Office matched existing verified record {existing.verifiable_store_id}.",
        )

    new_store = Store(
        owner_phone=current_user.phone,
        name=payload.store_name.strip(),
        address=payload.address.strip(),
        locality=payload.locality or "Indiranagar (~1.5 km)",
        lat=settings.default_lat + 0.009,
        lng=settings.default_lng + 0.008,
        verifiable_store_number=store_number,
        verifiable_store_id=store_code,
        verification_status="verified",
        image_url="/stores/store_sharma.png",
        rating=4.8,
        is_active=True,
    )
    db.add(new_store)
    await db.commit()
    await db.refresh(new_store)

    return VerifyStoreAddressResponse(
        store=_to_store_summary(new_store),
        head_office_message=f"Head Office approved! Assigned Store No: {store_number} & Store ID: {store_code}.",
    )
