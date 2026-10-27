/**
 * Central Input Validation Layer (P1-09)
 * Declarative lightweight schema validation for Express request bodies, query parameters, and route parameters.
 */

export const v = {
  string(opts = {}) {
    return (val, fieldName) => {
      if (val === undefined || val === null) {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      if (typeof val !== 'string') return `${fieldName} must be a string`;
      const s = opts.trim !== false ? val.trim() : val;
      if (opts.required && s.length === 0) return `${fieldName} cannot be empty`;
      if (opts.min !== undefined && s.length < opts.min) return `${fieldName} must be at least ${opts.min} characters`;
      if (opts.max !== undefined && s.length > opts.max) return `${fieldName} must be at most ${opts.max} characters`;
      if (opts.pattern && !opts.pattern.test(s)) return `${fieldName} has an invalid format`;
      return null;
    };
  },

  email(opts = {}) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return (val, fieldName) => {
      if (val === undefined || val === null || val === '') {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      if (typeof val !== 'string') return `${fieldName} must be a string`;
      const s = val.trim().toLowerCase();
      if (s.length > 254) return `${fieldName} exceeds maximum length of 254 characters`;
      if (!emailRegex.test(s)) return `${fieldName} must be a valid email address`;
      return null;
    };
  },

  phone(opts = {}) {
    // E.164 and common Ethiopian formats (+2519..., 09..., 07...)
    const phoneRegex = /^(\+?[0-9]{1,4}[\s-]?)?(\(?[0-9]{2,4}\)?[\s-]?)?[0-9]{3,4}[\s-]?[0-9]{3,4}$/;
    return (val, fieldName) => {
      if (val === undefined || val === null || val === '') {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      if (typeof val !== 'string') return `${fieldName} must be a string`;
      const s = val.trim();
      if (s.length < 7 || s.length > 20 || !phoneRegex.test(s)) {
        return `${fieldName} must be a valid phone number (7-20 digits)`;
      }
      return null;
    };
  },

  number(opts = {}) {
    return (val, fieldName) => {
      if (val === undefined || val === null || val === '') {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      const num = Number(val);
      if (isNaN(num)) return `${fieldName} must be a valid number`;
      if (opts.integer && !Number.isInteger(num)) return `${fieldName} must be an integer`;
      if (opts.min !== undefined && num < opts.min) return `${fieldName} must be at least ${opts.min}`;
      if (opts.max !== undefined && num > opts.max) return `${fieldName} must be at most ${opts.max}`;
      if (opts.positive && num <= 0) return `${fieldName} must be greater than 0`;
      return null;
    };
  },

  boolean(opts = {}) {
    return (val, fieldName) => {
      if (val === undefined || val === null) {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      if (typeof val !== 'boolean' && val !== 'true' && val !== 'false') {
        return `${fieldName} must be a boolean`;
      }
      return null;
    };
  },

  oneOf(allowedValues = [], opts = {}) {
    return (val, fieldName) => {
      if (val === undefined || val === null || val === '') {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      if (!allowedValues.includes(val)) {
        return `${fieldName} must be one of: ${allowedValues.join(', ')}`;
      }
      return null;
    };
  },

  object(shape = {}, opts = {}) {
    return (val, fieldName) => {
      if (val === undefined || val === null) {
        if (opts.required) return `${fieldName} is required`;
        return null;
      }
      if (typeof val !== 'object' || Array.isArray(val)) {
        return `${fieldName} must be an object`;
      }

      // Check unknown fields if not allowed
      if (!opts.allowUnknown) {
        const allowedKeys = Object.keys(shape);
        const unknownKeys = Object.keys(val).filter((k) => !allowedKeys.includes(k));
        if (unknownKeys.length > 0) {
          return `Unknown field(s) in ${fieldName}: ${unknownKeys.join(', ')}`;
        }
      }

      for (const [key, validator] of Object.entries(shape)) {
        const error = validator(val[key], `${fieldName}.${key}`);
        if (error) return error;
      }

      return null;
    };
  }
};

/**
 * Validate an object against a schema shape:
 * const { valid, errors } = validate(req.body, { email: v.email({ required: true }) });
 */
export function validate(data, schema, options = {}) {
  const errors = [];
  const target = data || {};

  if (!options.allowUnknown) {
    const allowedKeys = Object.keys(schema);
    const unknownKeys = Object.keys(target).filter((k) => !allowedKeys.includes(k));
    if (unknownKeys.length > 0) {
      errors.push({
        field: 'unknown_fields',
        message: `Unknown field(s) not permitted: ${unknownKeys.join(', ')}`
      });
    }
  }

  for (const [field, validator] of Object.entries(schema)) {
    if (typeof validator === 'function') {
      const err = validator(target[field], field);
      if (err) errors.push({ field, message: err });
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Express middleware helper to enforce schema on request body, query or params:
 * router.post('/example', validateRequest({ body: { name: v.string({ required: true }) } }), handler);
 */
export function validateRequest({ body, query, params, allowUnknown = false } = {}) {
  return (req, res, next) => {
    if (body) {
      const result = validate(req.body, body, { allowUnknown });
      if (!result.valid) {
        return res.status(400).json({
          error: result.errors[0]?.message || 'Validation failed',
          details: result.errors
        });
      }
    }

    if (query) {
      const result = validate(req.query, query, { allowUnknown: true });
      if (!result.valid) {
        return res.status(400).json({
          error: result.errors[0]?.message || 'Validation failed on query parameters',
          details: result.errors
        });
      }
    }

    if (params) {
      const result = validate(req.params, params, { allowUnknown: true });
      if (!result.valid) {
        return res.status(400).json({
          error: result.errors[0]?.message || 'Validation failed on URL parameters',
          details: result.errors
        });
      }
    }

    next();
  };
}
