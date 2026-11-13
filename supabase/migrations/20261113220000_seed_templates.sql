-- Seed the four templates the Information Agent picks from (src/features/pipeline/templates/catalog.ts).
-- Every saved visual must reference a templates row, so nothing could be saved before this.
-- json_schema is z.toJSONSchema(payloadSchema, { io: "input" }): what the Generation Agent must emit.
-- templatesMigration.test.ts fails if the catalog and these rows drift; to change a template,
-- add a version 2 row in a new migration and set is_active = false on version 1.

insert into public.templates (key, version, subject, kind, json_schema) values
  ('math.formula', 1, 'math', 'equation', $json${
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "latex": {
      "type": "string",
      "minLength": 1,
      "maxLength": 500
    },
    "spokenForm": {
      "type": "string",
      "maxLength": 300
    }
  },
  "required": [
    "latex"
  ]
}$json$::jsonb),
  ('math.graph', 1, 'math', 'graph', $json${
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "xAxis": {
      "type": "object",
      "properties": {
        "label": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "min": {
          "type": "number"
        },
        "max": {
          "type": "number"
        }
      },
      "required": [
        "label",
        "min",
        "max"
      ]
    },
    "yAxis": {
      "type": "object",
      "properties": {
        "label": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "min": {
          "type": "number"
        },
        "max": {
          "type": "number"
        }
      },
      "required": [
        "label",
        "min",
        "max"
      ]
    },
    "curves": {
      "minItems": 1,
      "maxItems": 4,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "label": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "expression": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "label",
          "expression"
        ]
      }
    },
    "points": {
      "default": [],
      "maxItems": 20,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "x": {
            "type": "number"
          },
          "y": {
            "type": "number"
          },
          "label": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          }
        },
        "required": [
          "x",
          "y"
        ]
      }
    }
  },
  "required": [
    "xAxis",
    "yAxis",
    "curves"
  ]
}$json$::jsonb),
  ('econ.graph', 1, 'econ', 'graph', $json${
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "xAxis": {
      "type": "object",
      "properties": {
        "label": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "min": {
          "type": "number"
        },
        "max": {
          "type": "number"
        }
      },
      "required": [
        "label",
        "min",
        "max"
      ]
    },
    "yAxis": {
      "type": "object",
      "properties": {
        "label": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80
        },
        "min": {
          "type": "number"
        },
        "max": {
          "type": "number"
        }
      },
      "required": [
        "label",
        "min",
        "max"
      ]
    },
    "curves": {
      "minItems": 1,
      "maxItems": 6,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "label": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "role": {
            "type": "string",
            "enum": [
              "demand",
              "supply",
              "cost",
              "revenue",
              "other"
            ]
          },
          "points": {
            "minItems": 2,
            "maxItems": 50,
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "x": {
                  "type": "number"
                },
                "y": {
                  "type": "number"
                }
              },
              "required": [
                "x",
                "y"
              ]
            }
          }
        },
        "required": [
          "label",
          "role",
          "points"
        ]
      }
    },
    "shifts": {
      "default": [],
      "maxItems": 4,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "from": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "to": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          }
        },
        "required": [
          "from",
          "to"
        ]
      }
    },
    "markers": {
      "default": [],
      "maxItems": 10,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "x": {
            "type": "number"
          },
          "y": {
            "type": "number"
          },
          "label": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          }
        },
        "required": [
          "x",
          "y",
          "label"
        ]
      }
    }
  },
  "required": [
    "xAxis",
    "yAxis",
    "curves"
  ]
}$json$::jsonb),
  ('history.timeline', 1, 'history', 'timeline', $json${
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "events": {
      "minItems": 1,
      "maxItems": 30,
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "label": {
            "type": "string",
            "minLength": 1,
            "maxLength": 120
          },
          "dateLabel": {
            "type": "string",
            "minLength": 1,
            "maxLength": 40
          },
          "sortKey": {
            "type": "number"
          }
        },
        "required": [
          "label",
          "dateLabel",
          "sortKey"
        ]
      }
    }
  },
  "required": [
    "events"
  ]
}$json$::jsonb)
on conflict (key, version) do nothing;
