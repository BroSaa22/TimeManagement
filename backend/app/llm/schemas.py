"""JSON Schema definitions for structured LLM output."""

GOAL_BREAKDOWN_SCHEMA = {
    "name": "goal_breakdown",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {
            "plans": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "description": {"type": "string"},
                        "tasks": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "title": {"type": "string"},
                                    "description": {"type": "string"},
                                    "estimated_minutes": {"type": "integer"},
                                    "priority": {
                                        "type": "string",
                                        "enum": ["low", "medium", "high"]
                                    }
                                },
                                "required": [
                                    "title",
                                    "description",
                                    "estimated_minutes",
                                    "priority"
                                ],
                                "additionalProperties": False
                            }
                        }
                    },
                    "required": ["title", "description", "tasks"],
                    "additionalProperties": False
                }
            }
        },
        "required": ["plans"],
        "additionalProperties": False
    }
}
