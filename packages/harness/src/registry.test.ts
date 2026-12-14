import { describe, expect, it } from "vitest"
import {
  BUILTIN_PROVIDERS, DEFAULT_OLLAMA_URL, isLoopbackUrl, localDefault, normalizeOllamaUrl, resolveApiMode, unreachableMessage, withSettings,
  type StoredProvider,
} from "./registry"

const ollama = BUILTIN_PROVIDERS.find((p) => p.id === "ollama")!

describe("normalizeOllamaUrl", () => {
  it("keeps the server root and tolerates what people paste", () => {
    expect(normalizeOllamaUrl("http://localhost:11434")).toBe("http://localhost:11434")
    expect(normalizeOllamaUrl("  http://localhost:11434/  ")).toBe("http://localhost:11434")
    expect(normalizeOllamaUrl("http://192.168.1.20:11434/v1")).toBe("http://192.168.1.20:11434")
    expect(normalizeOllamaUrl("https://gpu.example.com/ollama/api/")).toBe("https://gpu.example.com/ollama")
    expect(normalizeOllamaUrl("HTTP://Box.Local:8080")).toBe("http://box.local:8080")
  })

  it("refuses anything that is not a plain http(s) address", () => {
    for (const bad of ["", "   ", "localhost:11434", "ftp://host", "file:///etc/passwd", "http://", "http://h?x=1", "http://user:pw@h", "not a url"]) {
      expect(normalizeOllamaUrl(bad), bad).toBeNull()
    }
  })
})

describe("isLoopbackUrl", () => {
  it("counts only this computer's own addresses, in any spelling the URL parser reads as one", () => {
    for (const local of [
      "http://localhost:11434", "HTTP://LOCALHOST", "https://localhost/", "  http://localhost  ",
      "http://127.0.0.1:11434", "http://127.9.8.7", "http://127.0.0.1.", "http://127.1",
      "http://2130706433", "http://0x7f000001", "http://0x7f.1", "http://0177.0.0.1", "http://%6cocalhost",
      "http://[::1]:11434", "http://[0:0:0:0:0:0:0:1]",
    ]) expect(isLoopbackUrl(local), local).toBe(true)
  })

  it("sends everything else to confirmation", () => {
    for (const remote of [
      "http://192.168.1.20:11434", "https://gpu.example.com", "http://10.0.0.1", "http://128.0.0.1",
      "http://0.0.0.0:11434", "http://[::]", "http://[::ffff:127.0.0.1]", "http://[::ffff:7f00:1]",
      "http://localhost.", "http://ollama.localhost:11434", "http://a.b.localhost", "http://.localhost", "http://a..localhost", "http://localhost.evil.com",
      "http://127.0.0.1.nip.io", "http://localhost@evil.com", "http://evil.com#@localhost", "http://evil.com/localhost",
      "http://mylocalhost", "localhost:11434", "", "not a url", "http://127.0.0.256",
    ]) expect(isLoopbackUrl(remote), remote).toBe(false)
  })
})

describe("withSettings", () => {
  it("points local Ollama at the configured server, and falls back to the default", () => {
    expect(withSettings(ollama, { ollamaBaseUrl: "http://10.0.0.5:11434/" }).baseURL).toBe("http://10.0.0.5:11434/v1")
    expect(withSettings(ollama, {}).baseURL).toBe(`${DEFAULT_OLLAMA_URL}/v1`)
    expect(withSettings(ollama, { ollamaBaseUrl: "garbage" }).baseURL).toBe(`${DEFAULT_OLLAMA_URL}/v1`)
  })

  it("leaves every other provider alone, Ollama Cloud included", () => {
    const cloud = BUILTIN_PROVIDERS.find((p) => p.id === "ollama-cloud")!
    expect(withSettings(cloud, { ollamaBaseUrl: "http://10.0.0.5:11434" })).toBe(cloud)
  })
})

describe("resolveApiMode", () => {
  const row = (kind: string, hasKey: boolean, isDefault = false): StoredProvider => ({ kind, hasKey, isDefault })

  it("honours the chosen provider without a key instead of falling back to one that has a key", () => {
    const r = resolveApiMode({ liveProviderId: "openai" }, [row("anthropic", true, true), row("openai", false)])
    expect(r.provider.id).toBe("openai")
    expect(r.ready).toBe(false)
  })

  it("is ready for a keyed or local provider, and for a key only the environment has", () => {
    expect(resolveApiMode({ liveProviderId: "anthropic" }, [row("anthropic", true)]).ready).toBe(true)
    expect(resolveApiMode({ liveProviderId: "ollama" }, []).ready).toBe(true)
    expect(resolveApiMode({ liveProviderId: "groq" }, [], (p) => p.id === "groq").ready).toBe(true)
  })

  it("uses the default row, then the first, when nothing was chosen", () => {
    expect(resolveApiMode({}, [row("groq", true), row("xai", true, true)]).provider.id).toBe("xai")
    expect(resolveApiMode({}, [row("groq", true)]).provider.id).toBe("groq")
    expect(resolveApiMode({}, []).ready).toBe(false)
  })

  it("runs the chosen model, and a recommendation when none is chosen", () => {
    expect(resolveApiMode({ liveProviderId: "ollama", liveModel: "qwen3:8b" }, []).model).toBe("qwen3:8b")
    expect(resolveApiMode({ liveProviderId: "anthropic" }, []).model).toBe("claude-haiku-5-5")
    expect(resolveApiMode({ liveModel: "stray" }, [row("groq", true)]).model).not.toBe("stray")
  })

  it("runs a model saved without its provider on the one configured provider that offers it", () => {
    const r = resolveApiMode({ liveModel: "MiniMax-M3" }, [row("openai", true, true), row("minimax", true)])
    expect(r.provider.id).toBe("minimax")
    expect(r.model).toBe("MiniMax-M3")
    expect(resolveApiMode({ liveModel: "MiniMax-M3" }, [row("openai", true, true)]).provider.id).toBe("openai")
    expect(resolveApiMode({ liveModel: "MiniMax-M3" }, [row("openai", true, true)]).model).not.toBe("MiniMax-M3")
    expect(resolveApiMode({ liveProviderId: "openai", liveModel: "MiniMax-M3" }, [row("minimax", true)]).provider.id).toBe("openai")
  })

  it("reads effort, with auto and junk as undefined", () => {
    expect(resolveApiMode({ liveEffort: "high" }, []).effort).toBe("high")
    expect(resolveApiMode({ liveEffort: "auto" }, []).effort).toBeUndefined()
    expect(resolveApiMode({ liveEffort: "ludicrous" }, []).effort).toBeUndefined()
  })

  it("carries the configured Ollama address", () => {
    expect(resolveApiMode({ liveProviderId: "ollama", ollamaBaseUrl: "http://nas:11434" }, []).provider.baseURL).toBe("http://nas:11434/v1")
  })
})

describe("unreachable", () => {
  it("names where a request that never arrived was sent", () => {
    const local = withSettings(ollama, { ollamaBaseUrl: "http://nas:11434" })
    expect(unreachableMessage(local)).toBe("Could not reach Ollama (local) at http://nas:11434. Is it running?")
  })
})

describe("localDefault", () => {
  const local = { keyless: true }
  it("falls to the server's first model only when the recommended one is not there", () => {
    expect(localDefault(local, [{ id: "fake-echo" }], undefined, "llama3.2")).toBe("fake-echo")
    expect(localDefault(local, [{ id: "fake-echo" }, { id: "llama3.2" }], undefined, "llama3.2")).toBe("")
    expect(localDefault(local, [{ id: "fake-echo" }], "qwen3", "llama3.2")).toBe("")
    expect(localDefault(local, [], undefined, "llama3.2")).toBe("")
    expect(localDefault({ keyless: false }, [{ id: "x" }], undefined, "y")).toBe("")
  })
})
