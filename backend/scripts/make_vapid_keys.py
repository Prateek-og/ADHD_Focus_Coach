"""
Makes a VAPID key pair for web push and writes it into backend/.env (gitignored):
VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, base64url. Never prints the private key.

    .venv\\Scripts\\python.exe scripts\\make_vapid_keys.py            # only if .env has none yet
    .venv\\Scripts\\python.exe scripts\\make_vapid_keys.py --print    # for a server: prints both, for its
                                                                    # environment settings (not for chat or git)

New keys make every saved subscription useless (the browsers subscribed with the old public
key): keep the same pair for the life of a deployment.
"""

import argparse
import base64
import pathlib
import re
import sys

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def make_pair() -> tuple[str, str]:
    key = ec.generate_private_key(ec.SECP256R1())
    private = b64(key.private_numbers().private_value.to_bytes(32, "big"))
    public = b64(key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))
    return public, private


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--print", action="store_true", help="print a new pair instead of writing .env")
    args = ap.parse_args()
    public, private = make_pair()
    if args.print:
        print(f"VAPID_PUBLIC_KEY={public}\nVAPID_PRIVATE_KEY={private}")
        return 0
    env = pathlib.Path(__file__).resolve().parent.parent / ".env"
    text = env.read_text(encoding="utf-8") if env.exists() else ""
    if re.search(r"^VAPID_PRIVATE_KEY=\S+", text, re.M):
        print(".env already has VAPID keys; left as they are.")
        return 0
    text = re.sub(r"^VAPID_(PUBLIC|PRIVATE)_KEY=.*\n?", "", text, flags=re.M)
    if text and not text.endswith("\n"):
        text += "\n"
    text += f"\n# Web push (scripts/make_vapid_keys.py). Never commit.\nVAPID_PUBLIC_KEY={public}\nVAPID_PRIVATE_KEY={private}\n"
    env.write_text(text, encoding="utf-8")
    print(f"Wrote VAPID keys to {env.name} (public key {public[:12]}...).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
