// Times each field with its own resolver (timeField) for `Server-Timing` (#354). It wraps the
// built schema, as the executor publishes no field events. Plain reads and introspection
// aren't timed.

import { isObjectType, type GraphQLResolveInfo, type GraphQLSchema, type ResponsePath } from 'graphql';
import { timeField } from '../_lib/timing.js';

/** A field's response path as dotted keys, list item numbers included: `games.wishlist.0.votes`. */
export function responsePathOf(path: ResponsePath): string {
  const keys: Array<string | number> = [];
  for (let at: ResponsePath | undefined = path; at; at = at.prev) keys.push(at.key);
  return keys.reverse().join('.');
}

/** Wraps every field with a resolver of its own in timeField(), and returns the schema. */
export function timedResolvers(schema: GraphQLSchema): GraphQLSchema {
  for (const type of Object.values(schema.getTypeMap())) {
    if (!isObjectType(type) || type.name.startsWith('__')) continue;
    for (const field of Object.values(type.getFields())) {
      const resolve = field.resolve;
      if (!resolve) continue;
      const label = `${type.name}.${field.name}`;
      field.resolve = (source: unknown, args: Record<string, unknown>, context: unknown, info: GraphQLResolveInfo) =>
        timeField(label, responsePathOf(info.path), () => resolve(source, args, context, info));
    }
  }
  return schema;
}
