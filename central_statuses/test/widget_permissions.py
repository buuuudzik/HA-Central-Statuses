"""Run without a live Home Assistant instance: python3 test/widget_permissions.py."""
import importlib.util
import sys
import types
import unittest
from pathlib import Path

for module in ("aiohttp", "homeassistant.auth.permissions.const", "homeassistant.components", "homeassistant.const"):
    sys.modules[module] = types.ModuleType(module)
sys.modules["homeassistant.auth.permissions.const"].POLICY_READ = "read"
sys.modules["homeassistant.components"].websocket_api = object()
sys.modules["homeassistant.const"].EVENT_HOMEASSISTANT_STOP = "stop"
spec = importlib.util.spec_from_file_location("central_statuses", Path(__file__).parents[1] / "custom_components/central_statuses/__init__.py")
integration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(integration)


class WidgetPermissions(unittest.TestCase):
    def test_requires_permission_for_all_dependencies(self):
        result = {"connected": True, "widgetsAdminOnly": False, "statuses": [
            {"id": "public", "name": "Public", "zone": "Room", "entities": ["sensor.allowed"], "value": 21},
            {"id": "mixed", "name": "Mixed", "zone": "Room", "entities": ["sensor.allowed", "sensor.private"], "value": 22},
        ]}
        perms = types.SimpleNamespace(check_entity=lambda entity, policy: (entity, policy) == ("sensor.allowed", "read"))
        regular = types.SimpleNamespace(is_admin=False, permissions=perms)
        admin = types.SimpleNamespace(is_admin=True, permissions=perms)
        self.assertEqual(integration.card_view(result, regular)["statuses"],
                         [{"id": "public", "name": "Public", "zone": "Room", "value": 21}])
        self.assertEqual(len(integration.card_view(result, admin)["statuses"]), 2)
        result["widgetsAdminOnly"] = True
        self.assertEqual(integration.card_view(result, regular), {"accessDenied": True, "statuses": []})


if __name__ == "__main__":
    unittest.main()
