import { describe, expect, it, vi } from 'vitest';
import type { ReadableSpan, SpanProcessor } from '@opentelemetry/sdk-trace-node';
import { conservaContenido, dejarSoloMedicion, esLangfuseLocal, limpiarSpan, sinContenido } from "./sin-contenido";

function spanCon(
  atributos: Record<string, unknown>,
  extra: { events?: { name: string; attributes?: Record<string, unknown> }[]; status?: { code: number; message?: string } } = {},
): ReadableSpan {
  return {
    attributes: atributos,
    events: extra.events ?? [],
    status: extra.status ?? { code: 0 },
  } as unknown as ReadableSpan;
}

function destinoFalso() {
  return {
    onStart: vi.fn(),
    onEnd: vi.fn(),
    forceFlush: vi.fn(async () => {}),
    shutdown: vi.fn(async () => {}),
  } satisfies SpanProcessor;
}

describe('dejarSoloMedicion', () => {
  it('quita el texto y deja la medición', () => {
    const atributos: Record<string, unknown> = {
      'gen_ai.input.messages': '[{"role":"user","content":"¿qué falta en el expediente?"}]',
      'gen_ai.system_instructions': 'Expediente: estudio de suelos',
      'gen_ai.tool.call.arguments': '{"consulta":"presupuesto"}',
      'gen_ai.tool.call.result': '{"contenido":"..."}',
      'ai.prompt.messages': '[...]',
      'ai.response.text': 'Falta el certificado de disponibilidad',
      'langfuse.observation.input': '...',
      'gen_ai.usage.input_tokens': 120,
      'gen_ai.request.model': 'claude-sonnet-5-5',
      'gen_ai.response.finish_reasons': ['stop'],
      'gen_ai.tool.name': 'leerDocumento',
      'ai.usage.outputTokens': 40,
      'session.id': 'conv-1',
      'user.id': 'user-1',
      'langfuse.trace.tags': ['chat', 'web'],
    };
    expect(dejarSoloMedicion(atributos)).toBe(7);
    expect(atributos).toEqual({
      'gen_ai.usage.input_tokens': 120,
      'gen_ai.request.model': 'claude-sonnet-5-5',
      'gen_ai.response.finish_reasons': ['stop'],
      'gen_ai.tool.name': 'leerDocumento',
      'ai.usage.outputTokens': 40,
      'session.id': 'conv-1',
      'user.id': 'user-1',
      'langfuse.trace.tags': ['chat', 'web'],
    });
  });

  it('quita los atributos que no conoce, aunque no estuvieran cuando se escribió la lista', () => {
    const atributos: Record<string, unknown> = {
      'ai.request.text': 'texto para transcribir',
      'ai.documents': ['expediente completo'],
      'ai.settings.context.usuario': 'correo@ejemplo.com',
      'ai.request.headers.authorization': 'Bearer secreto',
      'gen_ai.algo.nuevo': 'cualquier cosa',
    };
    expect(dejarSoloMedicion(atributos)).toBe(5);
    expect(atributos).toEqual({});
  });
});

describe('limpiarSpan', () => {
  it('quita el mensaje de la excepción y del estado, y deja el tipo y el código', () => {
    const span = spanCon(
      { 'http.response.status_code': 400, 'gen_ai.request.model': 'claude-sonnet-5-5' },
      {
        events: [
          {
            name: 'exception',
            attributes: {
              'exception.type': 'AI_APICallError',
              'exception.message': 'Invalid input: "¿qué falta en el expediente?"',
              'exception.stacktrace': 'at ...',
            },
          },
          { name: 'ai.stream.firstChunk', attributes: { 'ai.stream.msToFirstChunk': 320 } },
        ],
        status: { code: 2, message: 'Invalid input: "¿qué falta en el expediente?"' },
      },
    );
    limpiarSpan(span);
    expect(span.attributes).toEqual({ 'http.response.status_code': 400, 'gen_ai.request.model': 'claude-sonnet-5-5' });
    expect(span.events.map((evento) => evento.attributes)).toEqual([
      { 'exception.type': 'AI_APICallError' },
      { 'ai.stream.msToFirstChunk': 320 },
    ]);
    expect(span.status).toEqual({ code: 2 });
  });
});

describe('sinContenido', () => {
  it('limpia el span antes de exportarlo a un Langfuse remoto', () => {
    const destino = destinoFalso();
    const span = spanCon(
      { 'gen_ai.output.messages': 'respuesta', 'gen_ai.usage.output_tokens': 5 },
      { status: { code: 2, message: 'respuesta' } },
    );
    sinContenido(destino, false).onEnd(span);
    expect(destino.onEnd).toHaveBeenCalledWith(span);
    expect(span.attributes).toEqual({ 'gen_ai.usage.output_tokens': 5 });
    expect(span.status).toEqual({ code: 2 });
  });

  it('conserva el contenido cuando Langfuse es local', () => {
    const destino = destinoFalso();
    const span = spanCon({ 'gen_ai.output.messages': 'respuesta' }, { status: { code: 2, message: 'falló' } });
    sinContenido(destino, true).onEnd(span);
    expect(span.attributes).toEqual({ 'gen_ai.output.messages': 'respuesta' });
    expect(span.status).toEqual({ code: 2, message: 'falló' });
  });
});

describe('esLangfuseLocal', () => {
  it.each([
    ['http://localhost:3033', true],
    ['http://127.0.0.1:3033', true],
    ['http://[::1]:3033', true],
    ['https://cloud.langfuse.com', false],
    ['https://localhost.attacker.com', false],
    ['no es una url', false],
    [undefined, false],
  ])('%s → %s', (url, esperado) => {
    expect(esLangfuseLocal(url)).toBe(esperado);
  });
});

describe('conservaContenido', () => {
  it.each([
    ['http://localhost:3033', undefined, true],
    ['https://us.cloud.langfuse.com', undefined, false],
    ['https://us.cloud.langfuse.com', 'true', true],
    ['https://us.cloud.langfuse.com', 'false', false],
    ['https://us.cloud.langfuse.com', '1', false],
    ['https://us.cloud.langfuse.com', 'TRUE', false],
    [undefined, 'true', true],
  ])('%s con %s → %s', (url, bandera, esperado) => {
    expect(conservaContenido(url, bandera)).toBe(esperado);
  });
});
