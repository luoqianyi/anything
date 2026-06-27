// POST /v1/messages — Anthropic 原生 Messages API 格式
// 供 Claude Code 等以 Anthropic SDK 直连的客户端使用

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

const PROXY_API_KEY = process.env.PROXY_API_KEY;
const BASE_URL = process.env.NEXT_PUBLIC_CREATE_BASE_URL;
const PROJECT_TOKEN = process.env.ANYTHING_PROJECT_TOKEN;

// 根据模型名映射到平台集成端点
function getAnthropicIntegration(model: string): string {
  const m = model.toLowerCase();
  if (m.includes('haiku')) return 'anthropic-claude-haiku';
  if (m.includes('opus-4-8')) return 'anthropic-claude-opus-4-8';
  if (m.includes('opus-4-7')) return 'anthropic-claude-opus-4-7';
  if (m.includes('opus-4-6')) return 'anthropic-claude-opus-4-6';
  if (m.includes('opus-4-1')) return 'anthropic-claude-opus-4-1';
  if (m.includes('opus')) return 'anthropic-claude-opus-4-1';
  if (m.includes('sonnet-4-5')) return 'anthropic-claude-sonnet-4-5';
  if (m.includes('sonnet')) return 'anthropic-claude-sonnet-4';
  if (m.includes('fable')) return 'anthropic-claude-fable-5';
  // 默认 Sonnet 4
  return 'anthropic-claude-sonnet-4';
}

// 将 Anthropic content 转换为纯字符串
function contentToString(content: unknown): string {
  if (typeof content === 'string') return content;
  if (content === null || content === undefined) return '';
  if (Array.isArray(content)) {
    return content
      .map((block: unknown) => {
        if (typeof block === 'string') return block;
        const b = block as Record<string, unknown>;
        if (b.type === 'text') return String(b.text ?? '');
        if (b.type === 'tool_result') {
          const inner = b.content;
          if (typeof inner === 'string') return inner;
          if (Array.isArray(inner)) return contentToString(inner);
          return '';
        }
        return '';
      })
      .join('\n');
  }
  return String(content);
}

// 把 Anthropic 格式 messages 转换为平台集成所需的简单格式
function convertMessages(
  messages: Array<Record<string, unknown>>,
  system?: string
): Array<{ role: string; content: string }> {
  const result: Array<{ role: string; content: string }> = [];

  if (system) {
    result.push({ role: 'system', content: system });
  }

  for (const msg of messages) {
    const role = String(msg.role ?? 'user');
    if (role === 'user' || role === 'assistant') {
      result.push({ role, content: contentToString(msg.content) });
    }
  }

  return result;
}

// 从平台集成响应（OpenAI 兼容格式）转回 Anthropic Messages API 格式
function toAnthropicResponse(
  integrationResp: Record<string, unknown>,
  model: string
): Record<string, unknown> {
  const choices = integrationResp.choices as Array<Record<string, unknown>>;
  const msg = choices?.[0]?.message as Record<string, unknown>;
  const finishReason = String(choices?.[0]?.finish_reason ?? 'end_turn');

  const stopReason =
    finishReason === 'tool_calls'
      ? 'tool_use'
      : finishReason === 'length'
        ? 'max_tokens'
        : 'end_turn';

  const textContent = contentToString(msg?.content);

  return {
    id: String(integrationResp.id ?? `msg_${Date.now()}`),
    type: 'message',
    role: 'assistant',
    content: [{ type: 'text', text: textContent }],
    model,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: {
      input_tokens: (integrationResp.usage as Record<string, number>)?.prompt_tokens ?? 0,
      output_tokens: (integrationResp.usage as Record<string, number>)?.completion_tokens ?? 0,
    },
  };
}

export async function POST(request: Request) {
  // 1. 鉴权
  const authHeader = request.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!PROXY_API_KEY || token !== PROXY_API_KEY) {
    return Response.json(
      {
        type: 'error',
        error: { type: 'authentication_error', message: 'Invalid API key' },
      },
      { status: 401 }
    );
  }

  // 2. 解析请求体
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { type: 'error', error: { type: 'invalid_request_error', message: 'Invalid JSON body' } },
      { status: 400 }
    );
  }

  const model = String(body.model ?? 'claude-sonnet-4');
  const stream = Boolean(body.stream);
  const system = body.system ? contentToString(body.system) : undefined;
  const rawMessages = (body.messages as Array<Record<string, unknown>>) ?? [];

  const messages = convertMessages(rawMessages, system);
  const integration = getAnthropicIntegration(model);
  const integrationUrl = `${BASE_URL}/integrations/${integration}/`;

  // 3. 调用平台集成
  const upstreamResp = await fetch(integrationUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${PROJECT_TOKEN}`,
    },
    body: JSON.stringify({ messages, stream }),
  });

  if (!upstreamResp.ok) {
    const errText = await upstreamResp.text().catch(() => 'upstream error');
    return Response.json(
      {
        type: 'error',
        error: {
          type: 'api_error',
          message: `Upstream error ${upstreamResp.status}: ${errText}`,
        },
      },
      { status: upstreamResp.status }
    );
  }

  // 4a. 非流式：转换为 Anthropic 格式返回
  if (!stream) {
    const json = (await upstreamResp.json()) as Record<string, unknown>;
    const anthropicResp = toAnthropicResponse(json, model);
    return Response.json(anthropicResp);
  }

  // 4b. 流式：将 OpenAI SSE 转换为 Anthropic SSE 格式
  const encoder = new TextEncoder();
  const msgId = `msg_${Date.now()}`;
  let _inputTokens = 0;
  let outputTokens = 0;
  let blockIndex = 0;

  const readable = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        const line = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(line));
      };

      // 发送 message_start
      send('message_start', {
        type: 'message_start',
        message: {
          id: msgId,
          type: 'message',
          role: 'assistant',
          content: [],
          model,
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 0, output_tokens: 0 },
        },
      });

      // 开始第一个 content_block（text）
      send('content_block_start', {
        type: 'content_block_start',
        index: blockIndex,
        content_block: { type: 'text', text: '' },
      });

      send('ping', { type: 'ping' });

      try {
        const reader = upstreamResp.body?.getReader();
        if (!reader) throw new Error('No response body');

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const raw = line.slice(5).trim();
            if (raw === '[DONE]') continue;

            let chunk: Record<string, unknown>;
            try {
              chunk = JSON.parse(raw);
            } catch {
              continue;
            }

            const delta = (chunk.choices as Array<Record<string, unknown>>)?.[0]?.delta as Record<
              string,
              unknown
            >;
            if (!delta) continue;

            // 文本 delta
            if (typeof delta.content === 'string' && delta.content) {
              outputTokens += Math.ceil(delta.content.length / 4);
              send('content_block_delta', {
                type: 'content_block_delta',
                index: blockIndex,
                delta: { type: 'text_delta', text: delta.content },
              });
            }

            // tool_calls delta — 转换为 input_json_delta
            const toolCalls = delta.tool_calls as Array<Record<string, unknown>>;
            if (Array.isArray(toolCalls)) {
              for (const tc of toolCalls) {
                const fn = tc.function as Record<string, unknown>;
                if (tc.index === 0 && tc.id) {
                  // 关闭文本块，开启 tool_use 块
                  send('content_block_stop', { type: 'content_block_stop', index: blockIndex });
                  blockIndex++;
                  send('content_block_start', {
                    type: 'content_block_start',
                    index: blockIndex,
                    content_block: {
                      type: 'tool_use',
                      id: String(tc.id),
                      name: String(fn?.name ?? ''),
                      input: {},
                    },
                  });
                }
                if (fn?.arguments) {
                  send('content_block_delta', {
                    type: 'content_block_delta',
                    index: blockIndex,
                    delta: { type: 'input_json_delta', partial_json: String(fn.arguments) },
                  });
                }
              }
            }

            // finish_reason
            const finish = (chunk.choices as Array<Record<string, unknown>>)?.[0]?.finish_reason;
            if (finish) {
              const stopReason =
                finish === 'tool_calls'
                  ? 'tool_use'
                  : finish === 'length'
                    ? 'max_tokens'
                    : 'end_turn';

              send('content_block_stop', { type: 'content_block_stop', index: blockIndex });

              send('message_delta', {
                type: 'message_delta',
                delta: { stop_reason: stopReason, stop_sequence: null },
                usage: { output_tokens: outputTokens },
              });

              send('message_stop', { type: 'message_stop' });
            }
          }
        }
      } catch (err) {
        send('error', {
          type: 'error',
          error: {
            type: 'api_error',
            message: err instanceof Error ? err.message : 'Stream error',
          },
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  });
}
