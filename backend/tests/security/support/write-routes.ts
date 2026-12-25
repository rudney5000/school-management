import type { Application } from 'express';
import type { ZodTypeAny } from 'zod';

const WRITES = new Set(['post', 'put', 'patch', 'delete']);
const METHODS = new Set([...WRITES, 'get']);

/** A body field that names another record: what a client could point at the wrong school. */
export interface ReferenceField {
  /** "POST /api/grades" */
  route: string;
  /** "records[].studentId" */
  field: string;
}

type Layer = {
  name?: string;
  method?: string;
  handle: {
    stack?: Layer[];
    schemas?: { body?: ZodTypeAny; params?: ZodTypeAny; query?: ZodTypeAny };
  } & ((...args: never[]) => unknown);
  route?: { path: string; methods: Record<string, boolean>; stack: Layer[] };
  regexp?: RegExp;
};

/** The static mount path an Express 4 router layer was registered with. */
function mountPathOf(layer: Layer): string {
  const source = layer.regexp?.source ?? '';
  if (source === '^\\/?(?=\\/|$)') return '';
  return source
    .replace('^', '')
    .replace('\\/?(?=\\/|$)', '')
    .replace(/\\\//g, '/')
    .replace(/\(\?:\(\[\^\/]\+\?\)\)/g, ':param');
}

const looksLikeId = (key: string): boolean => /Ids?$/.test(key);

type Def = { typeName?: string; [key: string]: unknown };

/** Every body field that is a uuid or is named like an id, with its path in the body. */
export function referencesIn(schema: ZodTypeAny, path = ''): string[] {
  const def = schema._def as Def;
  const into = (inner: unknown, next = path) => referencesIn(inner as ZodTypeAny, next);

  switch (def.typeName) {
    case 'ZodObject': {
      const shape = (schema as unknown as { shape: Record<string, ZodTypeAny> }).shape;
      return Object.entries(shape).flatMap(([key, value]) =>
        referencesIn(value, path ? `${path}.${key}` : key),
      );
    }
    case 'ZodOptional':
    case 'ZodNullable':
    case 'ZodDefault':
    case 'ZodReadonly':
    case 'ZodCatch':
      return into(def.innerType);
    case 'ZodBranded':
      return into(def.type);
    case 'ZodEffects':
      return into(def.schema);
    case 'ZodPipeline':
      return into(def.in);
    case 'ZodLazy':
      return into((def.getter as () => unknown)());
    case 'ZodArray':
      return into(def.type, `${path}[]`);
    case 'ZodSet':
      return into(def.valueType, `${path}[]`);
    case 'ZodRecord':
      return into(def.valueType, `${path}{}`);
    case 'ZodTuple':
      return (def.items as unknown[]).flatMap((item) => into(item, `${path}[]`));
    case 'ZodIntersection':
      return [...into(def.left), ...into(def.right)];
    case 'ZodUnion':
    case 'ZodDiscriminatedUnion': {
      const options = def.options as unknown;
      const list = options instanceof Map ? [...options.values()] : (options as unknown[]);
      return list.flatMap((option) => into(option));
    }
    case 'ZodString': {
      const checks = (def.checks as { kind: string }[]) ?? [];
      const key =
        path
          .split('.')
          .pop()
          ?.replace(/\[\]|\{\}/g, '') ?? '';
      return checks.some((check) => check.kind === 'uuid') || looksLikeId(key) ? [path] : [];
    }
    default:
      return [];
  }
}

/** Every write route of the application, with the id fields of its body. */
export function referenceFieldsOf(app: Application): ReferenceField[] {
  const found = new Map<string, ReferenceField>();

  const walk = (stack: Layer[], prefix: string): void => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods).filter((m) => WRITES.has(m))) {
          const route = `${method.toUpperCase()} ${prefix}${layer.route.path}`;
          for (const handler of layer.route.stack) {
            if (handler.method && handler.method !== method) continue;
            const body = handler.handle.schemas?.body;
            if (!body) continue;
            for (const field of referencesIn(body)) {
              found.set(`${route} ${field}`, { route, field });
            }
          }
        }
      } else if (layer.name === 'router' && layer.handle.stack) {
        walk(layer.handle.stack, prefix + mountPathOf(layer));
      }
    }
  };

  const router = (app as unknown as { _router: { stack: Layer[] } })._router;
  walk(router.stack, '');
  return [...found.values()].sort((a, b) =>
    `${a.route} ${a.field}`.localeCompare(`${b.route} ${b.field}`),
  );
}

/** An id read from the address or the query string of any route, reads included. */
export interface AddressedId {
  /** "GET /api/students/:id" */
  route: string;
  where: 'params' | 'query';
  field: string;
}

export function addressedIdsOf(app: Application): AddressedId[] {
  const found = new Map<string, AddressedId>();

  const walk = (stack: Layer[], prefix: string): void => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods).filter((m) => METHODS.has(m))) {
          const route = `${method.toUpperCase()} ${prefix}${layer.route.path}`;
          for (const handler of layer.route.stack) {
            if (handler.method && handler.method !== method) continue;
            for (const where of ['params', 'query'] as const) {
              const schema = handler.handle.schemas?.[where];
              if (!schema) continue;
              for (const field of referencesIn(schema)) {
                found.set(`${route} ${where} ${field}`, { route, where, field });
              }
            }
          }
        }
      } else if (layer.name === 'router' && layer.handle.stack) {
        walk(layer.handle.stack, prefix + mountPathOf(layer));
      }
    }
  };

  const router = (app as unknown as { _router: { stack: Layer[] } })._router;
  walk(router.stack, '');
  return [...found.values()].sort((a, b) =>
    `${a.route} ${a.where} ${a.field}`.localeCompare(`${b.route} ${b.where} ${b.field}`),
  );
}
