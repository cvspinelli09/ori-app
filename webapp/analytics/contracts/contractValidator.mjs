const own = (v,k) =>
  Object.prototype.hasOwnProperty.call(v,k);

function plain(v) {
  if (v === null || typeof v !== 'object') {
    return false;
  }

  const p = Object.getPrototypeOf(v);

  return p === Object.prototype || p === null;
}

function exact(v, keys) {
  return plain(v)
    && Object.keys(v).length === keys.length
    && keys.every(k => own(v,k));
}

export function validateCandidateRows(
  registry, source, report, rows
) {
  const key = `${source}/${report}`;

  if (!registry?.reports || !own(registry.reports,key)) {
    return false;
  }

  const spec = registry.reports[key];

  if (spec.validationMode !== 'candidate_shape_only') {
    return false;
  }

  if (!Array.isArray(rows) || rows.length > spec.maxRows) {
    return false;
  }

  for (const row of rows) {
    if (!exact(row,['dimensions','metrics'])) {
      return false;
    }

    if (!exact(row.dimensions,spec.dimensions)) {
      return false;
    }

    if (!exact(row.metrics,Object.keys(spec.metrics))) {
      return false;
    }

    for (const field of spec.dimensions) {
      const value = row.dimensions[field];

      if (typeof value !== 'string') {
        return false;
      }

      if (
        [...value].length < 1
        || [...value].length > spec.maxDimensionLength
        || value.includes('\u0000')
      ) {
        return false;
      }
    }

    for (const [field,rule] of Object.entries(spec.metrics)) {
      const value = row.metrics[field];

      if (
        typeof value !== 'number'
        || !Number.isFinite(value)
        || value < rule.minimum
        || value > rule.maximum
        || (
          rule.integerRequired
          && !Number.isInteger(value)
        )
      ) {
        return false;
      }
    }
  }

  return new TextEncoder().encode(
    JSON.stringify(rows)
  ).byteLength <= spec.maxPayloadBytes;
}

export function isCandidateActivationAuthorized() {
  return false;
}
