import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.database import Base, get_session
from backend.app.models import MarketplaceBusiness, MarketplaceProduct, ProductShareClick
from backend.app import product_link


class BackendStartupTests(unittest.TestCase):
    def test_uvicorn_entrypoint_starts_with_product_routes(self):
        with tempfile.TemporaryDirectory() as temp:
            env = {**os.environ, 'APP_ENV': 'development', 'DATABASE_URL': f'sqlite:///{temp}/test.db'}
            script = '''from fastapi.testclient import TestClient
from backend.app.main import app
with TestClient(app) as client:
    assert client.get('/health').status_code == 200
    response = client.get('/api/products/not-a-product')
    assert response.status_code == 404, response.text
    assert response.json()['detail'] == 'Product listing not found.', response.text
'''
            result = subprocess.run([sys.executable, '-c', script], env=env, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)


class ProductLinkTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.seller_id = uuid4()
        self.product_id = UUID('00112233-4455-6677-8899-aabbccddeeff')
        with self.sessions() as session:
            session.add(MarketplaceBusiness(id=self.seller_id, user_id=uuid4(), business_name='Harare Tech', phone_number='+263771234567', location='Harare'))
            session.add(MarketplaceProduct(id=self.product_id, business_id=self.seller_id, name='Samsung Galaxy A55', description='256GB smartphone', price=280, currency='USD', condition='new', in_stock=True))
            session.commit()
        app = FastAPI()
        app.include_router(product_link.router)
        def session_override():
            with self.sessions() as session:
                yield session
        app.dependency_overrides[get_session] = session_override
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.engine.dispose()

    def test_click_model_is_shared_not_declared_again(self):
        self.assertIs(product_link.ProductShareClick, ProductShareClick)
        self.assertIs(ProductShareClick.__table__, Base.metadata.tables['product_share_clicks'])

    def test_alba_express_compact_link_opens_the_exact_product(self):
        self.assertEqual(product_link.make_product_share_link(self.product_id), 'https://www.zimshopai.co.zw/alba-express/?p=ABEiM0RVZneImaq7zN3u_w&from=tiktok')
        response = self.client.get('/api/products/ABEiM0RVZneImaq7zN3u_w?from=tiktok')
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['id'], str(self.product_id))
        self.assertEqual(response.json()['name'], 'Samsung Galaxy A55')
        self.assertEqual(response.json()['seller_id'], str(self.seller_id))
        self.assertEqual(response.json()['share_link'], product_link.make_product_share_link(self.product_id))
        with self.sessions() as session:
            self.assertEqual(session.scalar(select(func.count()).select_from(ProductShareClick)), 1)

    def test_legacy_uuid_link_still_opens_the_exact_product(self):
        response = self.client.get(f'/api/products/{self.product_id}')
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['id'], str(self.product_id))

    def test_missing_product_returns_not_found(self):
        self.assertEqual(self.client.get(f'/api/products/{uuid4()}').status_code, 404)

    def test_paused_product_is_not_opened(self):
        with self.sessions() as session:
            product = session.get(MarketplaceProduct, self.product_id)
            self.assertIsNotNone(product)
            product.active = False
            session.commit()
        self.assertEqual(self.client.get(f'/api/products/{self.product_id}').status_code, 404)


if __name__ == '__main__':
    unittest.main()
