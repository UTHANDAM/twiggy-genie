"""Typed SDK tools, with identity established exclusively by HTTP middleware."""

import os
from contextvars import ContextVar
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from .commerce import Search, Menu, Add, Edit, Place, Track, Empty, Result, execute
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse
from .db import identity

local_names = ["127.0.0.1", "localhost", "[::1]"]
public_names = [
    v.strip()
    for v in (
        os.getenv("PUBLIC_HOSTS", "") + "," + os.getenv("RENDER_EXTERNAL_HOSTNAME", "")
    ).split(",")
    if v.strip()
]
allowed_hosts = local_names + [name + ":*" for name in local_names] + public_names
allowed_origins = ["https://" + name for name in public_names] + [
    "http://" + name + ":*" for name in local_names
]

owner = ContextVar("owner")
mcp = FastMCP(
    "Twiggy Genie",
    stateless_http=True,
    json_response=True,
    streamable_http_path="/mcp",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=allowed_hosts,
        allowed_origins=allowed_origins,
    ),
)


class Bearer:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        header = headers.get(b"authorization", b"").decode("latin1")
        scheme, _, token = header.partition(" ")
        uid = (
            await run_in_threadpool(identity, token)
            if scheme.lower() == "bearer"
            else None
        )
        if not uid:
            return await JSONResponse(
                {"detail": "Use a valid bearer token from a server-side client."},
                401,
                headers={"WWW-Authenticate": "Bearer"},
            )(scope, receive, send)
        marker = owner.set(uid)
        try:
            await self.app(scope, receive, send)
        finally:
            owner.reset(marker)


def register(name, model, description):
    # Expose flat parameters to MCP clients, not a nested "args" object.
    import inspect
    from typing import Annotated

    async def call(**kwargs):
        return await run_in_threadpool(
            execute, owner.get(), name, model.model_validate(kwargs)
        )

    call.__name__ = name
    call.__signature__ = inspect.Signature(
        [
            inspect.Parameter(
                k,
                inspect.Parameter.KEYWORD_ONLY,
                annotation=Annotated[f.annotation, *f.metadata]
                if f.metadata
                else f.annotation,
                default=inspect.Parameter.empty
                if f.is_required()
                else f.get_default(call_default_factory=True),
            )
            for k, f in model.model_fields.items()
        ],
        return_annotation=Result,
    )
    mcp.tool(name=name, description=description, structured_output=True)(call)


TOOLS = {
    "search_restaurants": (
        Search,
        "Find open restaurants and profile-compatible dishes. max_total covers quantity. max_eta is in minutes.",
    ),
    "get_menu": (
        Menu,
        "List compatible dishes for a restaurant_id in the current city.",
    ),
    "add_to_cart": (
        Add,
        "Add dish_id and quantity. To swap one line, supply swap.dish_id and its current quantity. Set replace only if asked to replace the whole cart. Pass constraints from the search.",
    ),
    "update_cart": (Edit, "Set absolute quantity; zero removes the dish."),
    "view_cart": (Empty, "Show current cart, total, budget and ETA."),
    "preview_order": (
        Empty,
        "Show exact cart and obtain a short-lived confirmation ID. Always show user the preview and wait for explicit yes.",
    ),
    "place_order": (
        Place,
        "ONLY call after explicit approval of the displayed preview. Above ₹2,000 the first call returns a new ID, not an order. Ask again and wait for a separate yes before using it.",
    ),
    "track_order": (Track, "Get a current order by order_id."),
    "cancel_order": (
        Track,
        "Cancel an owned order before preparation, only if requested.",
    ),
}
for name, (model, description) in TOOLS.items():
    register(name, model, description)
