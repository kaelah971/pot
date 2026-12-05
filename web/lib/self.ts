import { SelfAgentVerifier } from "@selfxyz/agent-sdk";

let verifier: SelfAgentVerifier | null = null;
function getVerifier() {
  if (!verifier) {
    verifier = SelfAgentVerifier.create()
      .network("mainnet")
      .sybilLimit(0)
      .rateLimit({ perMinute: 30 })
      .build();
  }
  return verifier;
}

export async function verifySelfRequest(req: Request) {
  const raw = await req.text();
  const h = req.headers;
  const signature = h.get("x-self-agent-signature") || "";
  const timestamp = h.get("x-self-agent-timestamp") || "";
  const keytype = h.get("x-self-agent-keytype") || undefined;
  const agentKey = h.get("x-self-agent-key") || undefined;
  if (!signature || !timestamp) {
    return { raw, result: { valid: false, error: "Missing agent authentication headers" } as any };
  }
  const url = new URL(req.url);
  const result = await getVerifier().verify({
    signature,
    timestamp,
    method: req.method,
    url: url.pathname + url.search,
    body: raw,
    keytype,
    agentKey,
  });
  return { raw, result };
}
