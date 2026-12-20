import json
import os
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types

BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(title="nibbl-api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

SCAN_PROMPT = """
You are a pet food safety scanner for dogs and cats.
Analyze the uploaded food or packaging label image.
Return ONLY valid JSON with these exact keys:
{
  "item_detected": "short name of food or label",
  "status": "safe" | "caution" | "toxic" | "unknown",
  "reason": "concise explanation of why",
  "check_label_warning": true or false
}
Rules:
- Use "toxic" for onion, garlic, grapes/raisins, chocolate, caffeine, xylitol/artificial sweeteners, alcohol, or heavy seasonings clearly present.
- Use "caution" when ingredients are uncertain, processed/salty, or have bones/choking risks.
- Set check_label_warning to true for packaged foods, sauces, pouches, or unclear labels.
""".strip()


def get_gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY is not configured on the server.",
        )
    return genai.Client(api_key=api_key)


@app.get("/health")
def health():
    return {"status": "ok", "service": "nibbl-api"}


@app.post("/scan-food")
async def scan_food(file: UploadFile = File(...)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload an image file.")

    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")

    client = get_gemini_client()

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=file.content_type),
                SCAN_PROMPT,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
            ),
        )
        raw_text = (response.text or "").strip()
        parsed = json.loads(raw_text)
    except json.JSONDecodeError:
        parsed = {
            "item_detected": "Unparsed food label",
            "status": "unknown",
            "reason": "Could not parse a structured safety result from the scan.",
            "check_label_warning": True,
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Scan failed: {exc}") from exc

    return {
        "item_detected": parsed.get("item_detected") or "Unknown item",
        "status": parsed.get("status") or "unknown",
        "reason": parsed.get("reason") or "No additional scan details were provided.",
        "check_label_warning": bool(parsed.get("check_label_warning", True)),
    }


# Mount AFTER API routes so /health and /scan-food are never shadowed
app.mount("/", StaticFiles(directory=BASE_DIR, html=True), name="static")
