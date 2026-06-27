type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'image'; source?: unknown };

type MessageContent = string | null | ContentPart[];

interface IncomingMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: MessageContent;
  tool_calls?: unknown[];
  tool_call_id?: string;
  name?: string;
}

interface IntegrationMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// Map model id to integration path
const MODEL_INTEGRATION: Record<string, string> = {
  'gpt-4': '/integrations/chat-gpt/conversationgpt4',
  o3: '/integrations/openai-o3',
  'gpt-oss': '/integrations/gpt-oss',
  'claude-haiku': '/integrations/anthropic-claude-haiku',
  'claude-sonnet-4': '/integrations/anthropic-claude-sonnet-4',
  'claude-sonnet-4-5': '/integrations/anthropic-claude-sonnet-4-5',
  'claude-opus-4-1': '/integrations/anthropic-claude-opus-4-1',
  'claude-opus-4-6': '/integrations/anthropic-claude-opus-4-6',
  'claude-opus-4-7': '/integrations/anthropic-claude-opus-4-7',
  'claude-opus-4-8': '/integrations/anthropic-claude-opus-4-8',
  'claude-fable-5': '/integrations/anthropic-claude-fable-5',
};

// Flatten any content format to a plain string
function contentToString(content: MessageContent): string {
  if (!content) return '';
  if (typeof content === 'string') return content;
  return content
    .map((part) => {
      if (part.type === 'text') return part.text;
      if (part.type === 'image_url') return '[image]';
      return '';
    })
    .join('');
}

// Convert incoming OpenAI-format messages to integration format
function convertMessages(messages: IncomingMessage[]): IntegrationMessage[] {
  const out: IntegrationMessage[] = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      out.push({ role: 'system', content: contentToString(msg.content) });
      continue;
    }

    if (msg.role === 'tool') {
      // Merge tool results into the previous user message or add a new user turn
      const toolText = `[tool result (id: ${msg.tool_call_id ?? '?'})] ${contentToString(msg.content)}`;
      const last = out[out.length - 1];
      if (last && last.role === 'user') {
        last.content = last.content + '\n' + toolText;
      } else {
        out.push({ role: 'user', content: toolText });
      }
      continue;
    }

    if (msg.role === 'assistant') {
      let text = contentToString(msg.content);
      // Append tool_calls as a readable text block so context isn't lost
      if (msg.tool_calls && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
        text += '\n[tool_calls: ' + JSON.stringify(msg.tool_calls) + ']';
      }
      out.push({ role: 'assistant', content: text });
      continue;
    }

    if (msg.role === 'user') {
      out.push({ role: 'user', content: contentToString(msg.content) });
    }
  }

  // Merge adjacent messages of the same role (some providers require strict alternation)
  const merged: IntegrationMessage[] = [];
  for (const m of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === m.role) {
      prev.content = prev.content + '\n' + m.content;
    } else {
      merged.push({ ...m });
    }
  }

  return merged;
}

// Normalise finish_reason to lowercase OpenAI convention
function normaliseFinishReason(raw: string | null | undefined): string {
  if (!raw) return 'stop';
  const lower = raw.toLowerCase();
  if (lower === 'end_turn') return 'stop';
  if (lower === 'tool_use') return 'tool_calls';
  return lower;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const proxyApiKey = process.env.PROXY_API_KEY;
  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!proxyApiKey || token !== proxyApiKey) {
    return Response.json(
      {
        error: {
          message: 'Invalid or missing API key.',
          type: 'invalid_request_error',
          code: 'invalid_api_key',
        },
      },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  // ── Parse body ────────────────────────────────────────────────────────────
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: { message: 'Invalid JSON body.', type: 'invalid_request_error' } },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const model = (body.model as string) ?? 'claude-sonnet-4';
  const messages = (body.messages as IncomingMessage[]) ?? [];
  const stream = body.stream === true;

  // ── Model routing ─────────────────────────────────────────────────────────
  const integrationPath = MODEL_INTEGRATION[model];
  if (!integrationPath) {
    return Response.json(
      {
        error: {
          message: `Unknown model: ${model}. Use GET /api/v1/models to list available models.`,
          type: 'invalid_request_error',
          code: 'model_not_found',
        },
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_CREATE_BASE_URL;
  const projectToken = process.env.ANYTHING_PROJECT_TOKEN;

  if (!baseUrl || !projectToken) {
    return Response.json(
      {
        error: {
          message: 'Server misconfiguration: missing integration credentials.',
          type: 'api_error',
        },
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  // ── Convert messages ──────────────────────────────────────────────────────
  const converted = convertMessages(messages);

  // ── Call integration ──────────────────────────────────────────────────────
  const integrationUrl = `${baseUrl}${integrationPath}`;
  const integrationBody: Record<string, unknown> = { messages: converted, stream };

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(integrationUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${projectToken}`,
      },
      body: JSON.stringify(integrationBody),
    });
  } catch (err) {
    console.error('[proxy] fetch error:', err);
    return Response.json(
      { error: { message: 'Upstream fetch failed.', type: 'api_error' } },
      { status: 502, headers: CORS_HEADERS }
    );
  }

  if (!upstreamRes.ok) {
    const errText = await upstreamRes.text().catch(() => 'unknown error');
    console.error('[proxy] upstream error:', upstreamRes.status, errText);
    return new Response(errText, {
      status: upstreamRes.status,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  // ── Streaming response ────────────────────────────────────────────────────
  if (stream) {
    const upstreamBody = upstreamRes.body;
    if (!upstreamBody) {
      return Response.json(
        { error: { message: 'Upstream returned no body for streaming.', type: 'api_error' } },
        { status: 502, headers: CORS_HEADERS }
      );
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const chatId = `chatcmpl-proxy-${Date.now()}`;
    const created = Math.floor(Date.now() / 1000);

    const transformedStream = new ReadableStream({
      async start(controller) {
        const reader = upstreamBody.getReader();
        let buffer = '';

        // Send keepalive every 5 seconds
        const keepaliveInterval = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(': keepalive\n\n'));
          } catch {
            clearInterval(keepaliveInterval);
          }
        }, 5000);

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;

              // Pass keepalive comments through
              if (trimmed.startsWith(':')) {
                controller.enqueue(encoder.encode(line + '\n'));
                continue;
              }

              if (!trimmed.startsWith('data:')) continue;
              const raw = trimmed.slice(5).trim();
              if (raw === '[DONE]') {
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                continue;
              }

              // Parse and normalise finish_reason
              try {
                const chunk = JSON.parse(raw);
                if (chunk.choices) {
                  for (const choice of chunk.choices) {
                    if (choice.finish_reason) {
                      choice.finish_reason = normaliseFinishReason(choice.finish_reason);
                    }
                  }
                }
                // Ensure id/model/created are present
                chunk.id = chunk.id ?? chatId;
                chunk.model = chunk.model ?? model;
                chunk.created = chunk.created ?? created;
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
              } catch {
                // Pass through unparseable lines as-is
                controller.enqueue(encoder.encode(`data: ${raw}\n\n`));
              }
            }
          }
        } catch (err) {
          console.error('[proxy] stream error:', err);
          const errChunk = {
            id: chatId,
            object: 'chat.completion.chunk',
            model,
            choices: [{ delta: {}, index: 0, finish_reason: 'stop' }],
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(errChunk)}\n\n`));
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        } finally {
          clearInterval(keepaliveInterval);
          controller.close();
        }
      },
    });

    return new Response(transformedStream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...CORS_HEADERS,
      },
    });
  }

  // ── Non-streaming response ────────────────────────────────────────────────
  let data: Record<string, unknown>;
  try {
    data = await upstreamRes.json();
  } catch {
    return Response.json(
      { error: { message: 'Failed to parse upstream response.', type: 'api_error' } },
      { status: 502, headers: CORS_HEADERS }
    );
  }

  // Normalise finish_reason in all choices
  if (Array.isArray(data.choices)) {
    for (const choice of data.choices as Array<Record<string, unknown>>) {
      if (choice.finish_reason) {
        choice.finish_reason = normaliseFinishReason(choice.finish_reason as string);
      }
    }
  }

  // Ensure OpenAI-compatible top-level fields
  data.object = 'chat.completion';
  data.model = data.model ?? model;
  data.created = data.created ?? Math.floor(Date.now() / 1000);

  return Response.json(data, { headers: CORS_HEADERS });
}
