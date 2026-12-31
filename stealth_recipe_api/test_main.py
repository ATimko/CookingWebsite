import json
import os
import sys
import types
import unittest
from unittest.mock import patch

# The scraper transport is only needed for live requests; unit tests exercise parsing offline.
stub = types.ModuleType("stealth_requests")
class _UnusedSession:
    def __init__(self, *args, **kwargs): pass
    def __enter__(self): return self
    def __exit__(self, *args): return False
stub.StealthSession = _UnusedSession
sys.modules.setdefault("stealth_requests", stub)
sys.path.insert(0, os.path.dirname(__file__))

from main import _fetch_image, _public_host, load_recipe_image, parse_recipe


class RecipeParserTests(unittest.TestCase):
    def test_extracts_recipe_jsonld(self):
        payload = {
            "@context": "https://schema.org",
            "@graph": [{
                "@type": "Recipe",
                "name": "Lemon pasta",
                "author": {"@type": "Person", "name": "A Cook"},
                "image": {"url": "/lemon.jpg"},
                "prepTime": "PT10M",
                "cookTime": "PT15M",
                "recipeYield": "4 servings",
                "recipeIngredient": ["2 cups pasta", "1 lemon"],
                "recipeInstructions": [
                    {"@type": "HowToStep", "text": "Boil the pasta."},
                    {"@type": "HowToStep", "text": "Add lemon."},
                ],
            }],
        }
        page = f'<script type="application/ld+json">{json.dumps(payload)}</script>'
        result = parse_recipe(page, "https://food.example/recipe/lemon")
        self.assertEqual(result["title"], "Lemon pasta")
        self.assertEqual(result["time"], 25)
        self.assertEqual(result["ingredients"], ["2 cups pasta", "1 lemon"])
        self.assertEqual(result["steps"], ["Boil the pasta.", "Add lemon."])
        self.assertEqual(result["image"], "https://food.example/lemon.jpg")

    def test_rejects_page_without_recipe_schema(self):
        with self.assertRaisesRegex(ValueError, "No complete Schema.org Recipe"):
            parse_recipe("<html><title>Nothing here</title></html>", "https://food.example/page")

    def test_rejects_local_hosts(self):
        for url in ("http://127.0.0.1/recipe", "http://localhost/recipe"):
            with self.subTest(url=url), self.assertRaisesRegex(ValueError, "private network"):
                _public_host(url)

    def test_fetches_supported_image_content(self):
        response = types.SimpleNamespace(
            status_code=200,
            headers={"content-type": "image/jpeg; charset=binary"},
            content=b"jpeg image",
        )

        class _Session(_UnusedSession):
            def get(self, *args, **kwargs):
                return response

        with patch("main._public_host"), patch("main.StealthSession", _Session):
            body, content_type = _fetch_image("https://images.example/lemon.jpg")

        self.assertEqual(body, b"jpeg image")
        self.assertEqual(content_type, "image/jpeg")

    def test_rejects_non_image_responses(self):
        response = types.SimpleNamespace(
            status_code=200,
            headers={"content-type": "text/html"},
            content=b"<html>not an image</html>",
        )

        class _Session(_UnusedSession):
            def get(self, *args, **kwargs):
                return response

        with patch("main._public_host"), patch("main.StealthSession", _Session):
            with self.assertRaisesRegex(ValueError, "supported image"):
                _fetch_image("https://images.example/lemon.jpg")

    def test_image_endpoint_allows_frontend_cross_origin_embedding(self):
        with patch("main._fetch_image", return_value=(b"jpeg image", "image/jpeg")):
            response = load_recipe_image("https://images.example/lemon.jpg")

        self.assertEqual(response.body, b"jpeg image")
        self.assertEqual(response.headers["content-type"], "image/jpeg")
        self.assertEqual(response.headers["cross-origin-resource-policy"], "cross-origin")


if __name__ == "__main__":
    unittest.main()
