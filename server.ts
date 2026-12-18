import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface SourceItem {
  url: string;
  title?: string;
}

function extractSourcesFromInteraction(interaction: unknown): SourceItem[] {
  const sources: SourceItem[] = [];
  const seen = new Set<string>();
  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps ?? [];
  for (const step of steps) {
    if (step.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block.type === "text" && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (
              ann.type === "url_citation" &&
              typeof ann.url === "string" &&
              ann.url.startsWith("https://") &&
              !seen.has(ann.url)
            ) {
              seen.add(ann.url);
              sources.push({
                url: ann.url,
                title: typeof ann.title === "string" ? ann.title : undefined,
              });
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 5);
}

function classifyGeminiError(err: unknown): { status: number; code: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  if (status === 429 || /RESOURCE_EXHAUSTED|429|rate/i.test(msg)) {
    return {
      status: 429,
      code: "rate_limited",
      message: "I'm getting too many requests right now, Krish. Give me a moment and try again.",
    };
  }
  if (status === 403 || status === 400 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return {
      status: status || 400,
      code: "invalid_key",
      message: "Please verify your GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  return {
    status: 500,
    code: "upstream_error",
    message: "I couldn't reach my AI core just now. Check your connection and try again.",
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req, res) => {
    const aiReady = Boolean(getAiClient());
    res.json({ ok: true, aiReady, webSearch: aiReady, images: aiReady });
  });

  app.post("/api/chat", async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "My AI core isn't configured yet. Add GEMINI_API_KEY in Settings > Secrets.",
        code: "missing_key",
      });
      return;
    }

    const {
      messages,
      systemInstruction,
      webSearch = false,
      imageBase64,
      imageMimeType,
    } = req.body as {
      messages?: IncomingMessage[];
      systemInstruction?: string;
      webSearch?: boolean;
      imageBase64?: string;
      imageMimeType?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: "Messages array is required." });
      return;
    }

    const recentMessages = messages.slice(-12);
    const latest = recentMessages[recentMessages.length - 1];
    if (!latest || typeof latest.content !== "string") {
      res.status(400).json({ error: "Invalid latest message." });
      return;
    }

    const priorHistory = recentMessages.slice(0, -1);
    const historyContext =
      priorHistory.length > 0
        ? "\n\nRecent conversation context:\n" +
          priorHistory
            .map((m) => `${m.role === "user" ? "Krish" : "Krishh"}: ${m.content}`)
            .join("\n")
        : "";

    const fullSystemInstruction = (systemInstruction || "") + historyContext;

    const input:
      | string
      | Array<
          | { type: "text"; text: string }
          | { type: "image"; mime_type: string; data: string }
        > =
      imageBase64 && imageMimeType
        ? [
            {
              type: "image",
              mime_type: imageMimeType,
              data: imageBase64,
            },
            {
              type: "text",
              text: latest.content,
            },
          ]
        : latest.content;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    try {
      const stream = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input,
        system_instruction: fullSystemInstruction,
        tools: webSearch ? [{ type: "google_search" }] : undefined,
        stream: true,
        store: false,
      });

      let fullText = "";
      let sources: SourceItem[] = [];

      for await (const event of stream) {
        if (
          event.event_type === "step.delta" &&
          event.delta?.type === "text" &&
          event.delta.text
        ) {
          fullText += event.delta.text;
          res.write(`data: ${JSON.stringify({ type: "delta", text: fullText })}\n\n`);
        } else if (event.event_type === "interaction.completed") {
          if (!fullText && Array.isArray(event.interaction?.steps)) {
            const chunks: string[] = [];
            for (const step of event.interaction.steps as Array<Record<string, unknown>>) {
              if (step.type === "model_output" && Array.isArray(step.content)) {
                for (const block of step.content as Array<Record<string, unknown>>) {
                  if (block.type === "text" && typeof block.text === "string") {
                    chunks.push(block.text);
                  }
                }
              }
            }
            if (chunks.length > 0) fullText = chunks.join("");
          }
          sources = extractSourcesFromInteraction(event.interaction);
        }
      }

      res.write(`data: ${JSON.stringify({ type: "done", text: fullText, sources })}\n\n`);
      res.end();
    } catch (err) {
      const info = classifyGeminiError(err);
      res.write(`data: ${JSON.stringify({ type: "error", code: info.code, message: info.message })}\n\n`);
      res.end();
    }
  });

  app.post("/api/weather", async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "Weather requires GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const rawCity = typeof req.body?.city === "string" ? req.body.city.trim() : "";
    const city = rawCity.slice(0, 80);
    if (!city) {
      res.status(400).json({ error: "City name is required." });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: `Look up the current weather in ${city}. Reply with concise real current values.`,
        tools: [{ type: "google_search" }],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              temp: { type: "string", description: "Current temperature with unit, e.g. 25°C" },
              cond: { type: "string", description: "Short weather condition, e.g. scattered clouds" },
              hum: { type: "string", description: "Humidity percentage, e.g. 72%" },
              wind: { type: "string", description: "Wind speed with unit, e.g. 12 km/h" },
            },
            required: ["temp", "cond", "hum", "wind"],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw) as {
        temp?: string;
        cond?: string;
        hum?: string;
        wind?: string;
      };
      res.json({
        city,
        temp: parsed.temp || "N/A",
        cond: parsed.cond || "N/A",
        hum: parsed.hum || "N/A",
        wind: parsed.wind || "N/A",
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Krishh server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
