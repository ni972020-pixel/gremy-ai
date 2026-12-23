import { getApps, initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function adminAuth() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error("Missing FIREBASE_SERVICE_ACCOUNT");
  const serviceAccount = JSON.parse(raw);
  const app = getApps()[0] || initializeApp({ credential: cert(serviceAccount) });
  return getAuth(app);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const authorization = req.headers.authorization || "";
    if (!authorization.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Войдите в аккаунт, чтобы пользоваться Gremy." });
    }
    await adminAuth().verifyIdToken(authorization.slice(7));
  } catch (error) {
    console.error("Firebase token verification failed:", error.message);
    return res.status(401).json({ error: "Сессия недействительна. Войдите снова." });
  }

  const apiKey = process.env.AI_API_KEY;
  const baseUrl = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.AI_MODEL;
  if (!apiKey || !model) {
    return res.status(503).json({ error: "AI-сервис ещё не настроен на сервере." });
  }

  const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const messages = incoming
    .filter(m => ["user", "assistant"].includes(m?.role) && typeof m?.content === "string")
    .slice(-20)
    .map(m => ({ role: m.role, content: m.content.slice(0, 12000) }));

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return res.status(400).json({ error: "Добавьте сообщение для Gremy." });
  }

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        messages: [
          { role: "system", content: "Ты Gremy — полезный, точный универсальный AI-ассистент. Отвечай на языке пользователя. Если не уверен, скажи об этом." },
          ...messages
        ]
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("AI provider error:", upstream.status);
      return res.status(502).json({ error: "AI-провайдер не смог обработать запрос. Проверьте настройки." });
    }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      return res.status(502).json({ error: "AI вернул пустой ответ." });
    }
    return res.status(200).json({ reply });
  } catch (error) {
    console.error("AI request failed:", error);
    return res.status(502).json({ error: "Не удалось связаться с AI-провайдером." });
  }
}