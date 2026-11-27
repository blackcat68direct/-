#!/usr/bin/env python3
"""
Предложка Рыжего и Чёрного Кота
Flask backend: serves the site + securely sends proposals to Telegram.
"""

import os
import time
import hashlib
import hmac
import json
from datetime import datetime
from functools import wraps
from flask import Flask, render_template, request, jsonify, session
from flask_cors import CORS
import requests

app = Flask(__name__, static_folder="static", template_folder="templates")
app.secret_key = os.environ.get("SECRET_KEY", "rkbk129-predlozhka-secret-change-me-in-prod")
CORS(app)

# === Telegram config ===
# Лучше задавать через переменные окружения на хостинге
BOT_TOKEN = os.environ.get("BOT_TOKEN", "9216540476:AAEA0KvU-T1DsibqWAMBxbXd5kk3aIWcSwM")
BOT_USERNAME = os.environ.get("BOT_USERNAME", "predlozhi_app")
CHAT_ID = int(os.environ.get("CHAT_ID", "-1005960678663"))  # @offpredlogRKBK
TELEGRAM_API = f"https://api.telegram.org/bot{BOT_TOKEN}"

# Simple in-memory rate limiting (IP + user)
rate_limit = {}  # key -> list of timestamps
RATE_LIMIT_SECONDS = 60
RATE_LIMIT_MAX = 3


def check_rate_limit(key: str) -> bool:
    now = time.time()
    if key not in rate_limit:
        rate_limit[key] = []
    # clean old
    rate_limit[key] = [t for t in rate_limit[key] if now - t < RATE_LIMIT_SECONDS]
    if len(rate_limit[key]) >= RATE_LIMIT_MAX:
        return False
    rate_limit[key].append(now)
    return True


def verify_telegram_auth(data: dict) -> bool:
    """Verify Telegram Login Widget hash according to official docs."""
    check_hash = data.get("hash")
    if not check_hash:
        return False
    auth_data = {k: v for k, v in data.items() if k != "hash"}
    data_check_arr = [f"{k}={v}" for k, v in sorted(auth_data.items())]
    data_check_string = "\n".join(data_check_arr)
    secret_key = hashlib.sha256(BOT_TOKEN.encode()).digest()
    calculated = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if calculated != check_hash:
        return False
    # Check auth_date is not too old (24h)
    auth_date = int(data.get("auth_date", 0))
    if time.time() - auth_date > 86400:
        return False
    return True


@app.route("/")
def index():
    return render_template("index.html", bot_username=BOT_USERNAME)


@app.route("/api/auth", methods=["POST"])
def auth():
    data = request.get_json(force=True) or {}
    if not verify_telegram_auth(data):
        return jsonify({"ok": False, "error": "Неверная авторизация Telegram"}), 401
    session["user"] = {
        "id": data.get("id"),
        "username": data.get("username") or f"id{data.get('id')}",
        "first_name": data.get("first_name", ""),
        "photo_url": data.get("photo_url", ""),
    }
    return jsonify({"ok": True, "user": session["user"]})


@app.route("/api/me")
def me():
    user = session.get("user")
    if not user:
        return jsonify({"ok": False}), 401
    return jsonify({"ok": True, "user": user})


@app.route("/api/logout", methods=["POST"])
def logout():
    session.pop("user", None)
    return jsonify({"ok": True})


@app.route("/api/submit", methods=["POST"])
def submit():
    user = session.get("user")
    if not user:
        return jsonify({"ok": False, "error": "Сначала войдите через Telegram"}), 401

    data = request.get_json(force=True) or {}
    channel = data.get("channel", "").strip()
    game = data.get("game", "").strip()
    idea = data.get("idea", "").strip()
    duration = data.get("duration", "").strip()

    if channel not in ("Рыжий Кот 68", "Чёрный Кот 68"):
        return jsonify({"ok": False, "error": "Неверный канал"}), 400
    if not game or not idea or not duration:
        return jsonify({"ok": False, "error": "Заполните все обязательные поля"}), 400
    if len(game) > 300 or len(idea) > 2000 or len(duration) > 50:
        return jsonify({"ok": False, "error": "Слишком длинный текст"}), 400

    # Rate limit by user id + IP
    ip = request.headers.get("X-Forwarded-For", request.remote_addr)
    key = f"{user['id']}:{ip}"
    if not check_rate_limit(key):
        return jsonify({"ok": False, "error": "Слишком много предложений. Подождите минуту."}), 429

    username = user.get("username") or f"id{user.get('id')}"
    if not username.startswith("@"):
        username = f"@{username}"

    text = (
        f"Название канала: {channel}\n\n"
        f"Кто отправил: {username}\n\n"
        f"Идея для видео:\n\n"
        f"Название игры: {game}\n\n"
        f"Что делать в игре: {idea}\n\n"
        f"Примерная длительность видео: {duration}"
    )

    try:
        resp = requests.post(
            f"{TELEGRAM_API}/sendMessage",
            json={
                "chat_id": CHAT_ID,
                "text": text,
                "disable_web_page_preview": True,
            },
            timeout=10,
        )
        result = resp.json()
        if not result.get("ok"):
            app.logger.error("Telegram error: %s", result)
            return jsonify({"ok": False, "error": "Ошибка отправки в Telegram. Попробуйте позже."}), 502
    except Exception as e:
        app.logger.exception("Send failed")
        return jsonify({"ok": False, "error": "Ошибка сети. Попробуйте позже."}), 502

    return jsonify({"ok": True, "message": "Предложение успешно отправлено!"})


@app.route("/health")
def health():
    return jsonify({"status": "ok", "time": datetime.utcnow().isoformat()})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)
