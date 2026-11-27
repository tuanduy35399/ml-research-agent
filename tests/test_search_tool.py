import json

import httpx
import pytest

from agent_service.src import tools


@pytest.mark.parametrize('query', [
    '', '   ', 'site:who.int', 'site:who.int site:pubmed.ncbi.nlm.nih.gov',
    '(SITE:who.int OR site:nih.gov)', 'site: who.int',
])
def test_invalid_search_returns_feedback_without_calling_tavily(monkeypatch, query):
    def provider(request):
        pytest.fail(f"Invalid query reached Tavily: {request.content!r}")

    monkeypatch.setattr(tools, 'tavily_client', lambda: httpx.AsyncClient(transport=httpx.MockTransport(provider)))
    result = tools.research_web.invoke({'query': query})
    assert result['results'] == []
    assert result['error'] and result['instruction']


def test_valid_search_preserves_keywords_and_site_filter(monkeypatch):
    requests_made = []

    def provider(request):
        requests_made.append(json.loads(request.content))
        return httpx.Response(200, json={'results': [{'url': 'https://who.int/example', 'content': 'Evidence'}]})

    monkeypatch.setattr(tools, 'tavily_client', lambda: httpx.AsyncClient(transport=httpx.MockTransport(provider)))
    result = tools.research_web.invoke({'query': 'AI healthcare applications site:who.int'})
    assert len(requests_made) == 1
    assert requests_made[0]['query'] == 'AI healthcare applications'
    assert requests_made[0]['include_domains'] == ['who.int']
    assert requests_made[0]['max_results'] == 5
    assert len(result['results']) == 1


def test_tavily_rejection_is_returned_to_agent_for_correction(monkeypatch):
    reject_query = httpx.MockTransport(lambda request: httpx.Response(400))
    monkeypatch.setattr(tools, 'tavily_client', lambda: httpx.AsyncClient(transport=reject_query))
    result = tools.research_web.invoke({'query': 'research terms'})
    assert result['results'] == [] and result['error']
    assert 'gọi lại' in result['instruction']
