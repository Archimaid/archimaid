import { elementTypes, relationshipTypes } from './catalogue.js';
import type { ArchiMatePropertyValue, ArchiMateSemanticModel } from './model.js';

export interface ArchiMatePropertyRule {
  readonly type: 'string' | 'number' | 'boolean';
  readonly required?: boolean;
  readonly enum?: readonly ArchiMatePropertyValue[];
  readonly appliesTo?: readonly string[];
}

export type ArchiMatePropertySchema = Readonly<Record<string, ArchiMatePropertyRule>>;

export interface ArchiMatePropertySchemaIssue {
  readonly entityId: string;
  readonly key: string;
  readonly missing: boolean;
  readonly message: string;
}

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);
const identifier = /^[a-zA-Z_]\w*(?:-\w+)*/u;
const conceptTypes = new Set<string>([...Object.keys(elementTypes), ...relationshipTypes]);
const ruleFields = new Set(['type', 'required', 'enum', 'appliesTo']);

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

function isPropertyType(value: unknown): value is ArchiMatePropertyRule['type'] {
  return value === 'string' || value === 'number' || value === 'boolean';
}

function hasType(value: unknown, type: ArchiMatePropertyRule['type']): value is ArchiMatePropertyValue {
  return typeof value === type && (typeof value !== 'number' || Number.isFinite(value));
}

function readRule(key: string, value: unknown, errors: string[]): ArchiMatePropertyRule | undefined {
  const prefix = 'Property schema "' + key + '"';
  if (!isRecord(value)) {
    errors.push(prefix + ' must be an object.');
    return undefined;
  }
  for (const field of Object.keys(value).sort(compare)) {
    if (!ruleFields.has(field)) errors.push(prefix + ' has unknown field "' + field + '".');
  }
  const type = value.type;
  if (!isPropertyType(type)) {
    errors.push(prefix + ' type must be string, number or boolean.');
    return undefined;
  }
  const required = value.required;
  if (Object.hasOwn(value, 'required') && typeof required !== 'boolean') {
    errors.push(prefix + ' required must be a boolean.');
  }
  let enumeration: ArchiMatePropertyValue[] | undefined;
  if (Object.hasOwn(value, 'enum')) {
    const candidates: unknown = value.enum;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      errors.push(prefix + ' enum must be a nonempty array.');
    } else {
      enumeration = [];
      const entries: readonly unknown[] = candidates;
      const seen = new Set<ArchiMatePropertyValue>();
      for (const entry of entries) {
        if (!hasType(entry, type)) {
          errors.push(prefix + ' enum values must have type ' + type + ' and numbers must be finite.');
        } else if (seen.has(entry)) {
          errors.push(prefix + ' enum contains duplicate value ' + JSON.stringify(entry) + '.');
        } else {
          seen.add(entry);
          enumeration.push(entry);
        }
      }
    }
  }
  let appliesTo: string[] | undefined;
  if (Object.hasOwn(value, 'appliesTo')) {
    const candidates: unknown = value.appliesTo;
    if (!Array.isArray(candidates)) {
      errors.push(prefix + ' appliesTo must be an array of element or relationship types.');
    } else {
      appliesTo = [];
      const entries: readonly unknown[] = candidates;
      for (const entry of entries) {
        if (typeof entry !== 'string' || !conceptTypes.has(entry)) {
          errors.push(prefix + ' appliesTo contains an unknown element or relationship type.');
        } else {
          appliesTo.push(entry);
        }
      }
    }
  }
  return {
    type,
    ...(typeof required === 'boolean' && { required }),
    ...(enumeration !== undefined && { enum: enumeration }),
    ...(appliesTo !== undefined && { appliesTo }),
  };
}

/** Validate and copy an optional manifest schema without coercing scalar values. */
export function readPropertySchema(value: unknown): {
  readonly schema?: ArchiMatePropertySchema;
  readonly errors: readonly string[];
} {
  const errors: string[] = [];
  if (!isRecord(value)) return { errors: ['Properties schema must be an object keyed by property identifiers.'] };
  const rules: [string, ArchiMatePropertyRule][] = [];
  for (const key of Object.keys(value).sort(compare)) {
    if (identifier.exec(key)?.[0] !== key) {
      errors.push('Property schema key "' + key + '" must be an identifier.');
      continue;
    }
    const rule = readRule(key, value[key], errors);
    if (rule) rules.push([key, rule]);
  }
  return errors.length > 0 ? { errors } : { schema: Object.fromEntries(rules), errors };
}

/** Rules constrain matching concept types; undeclared keys and other concept types remain allowed. */
export function validatePropertySchema(
  model: ArchiMateSemanticModel,
  schema: ArchiMatePropertySchema,
): readonly ArchiMatePropertySchemaIssue[] {
  const issues: ArchiMatePropertySchemaIssue[] = [];
  const rules = Object.entries(schema).sort(([left], [right]) => compare(left, right));
  for (const entity of [...model.elements, ...model.relationships]) {
    for (const [key, rule] of rules) {
      if (rule.appliesTo !== undefined && !rule.appliesTo.includes(entity.type)) continue;
      const properties = entity.properties;
      const present = properties !== undefined && Object.hasOwn(properties, key);
      if (!present) {
        if (rule.required) {
          issues.push({
            entityId: entity.id,
            key,
            missing: true,
            message: 'Property "' + key + '" is required on "' + entity.id + '".',
          });
        }
        continue;
      }
      const value = properties[key];
      const prefix = 'Property "' + key + '" on "' + entity.id + '"';
      if (!hasType(value, rule.type)) {
        issues.push({
          entityId: entity.id,
          key,
          missing: false,
          message: prefix + ' must have type ' + rule.type + (rule.type === 'number' ? ' with a finite value.' : '.'),
        });
      } else if (rule.enum !== undefined && !rule.enum.includes(value)) {
        issues.push({
          entityId: entity.id,
          key,
          missing: false,
          message: prefix + ' must be one of: ' + rule.enum.map((entry) => JSON.stringify(entry)).join(', ') + '.',
        });
      }
    }
  }
  return issues;
}
