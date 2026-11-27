from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from tavily.exceptions import BadRequestError

from agent_service.src import tools


@pytest.mark.parametrize('query', [
    '', '   ', 'site:who.int', 'site:who.int site:pubmed.ncbi.nlm.nih.gov',
    '(SITE:who.int OR site:nih.gov)', 'site: who.int',
])
def test_invalid_search_returns_feedback_without_calling_tavily(monkeypatch, query):
    client = Mock()
    monkeypatch.setattr(tools, 'TavilyClient', client)
    result = tools.research_web.invoke({'query': query})
    assert result['results'] == []
    assert result['error'] and result['instruction']
    client.assert_not_called()


def test_valid_search_preserves_keywords_and_site_filter(monkeypatch):
    search = Mock(return_value={'results': [{'url': 'https://who.int/example'}]})
    monkeypatch.setenv('TAVILY_API_KEY', 'test-key')
    monkeypatch.setattr(tools, 'TavilyClient', lambda api_key: SimpleNamespace(search=search))
    result = tools.research_web.invoke({'query': 'AI healthcare applications site:who.int'})
    search.assert_called_once_with(query='AI healthcare applications site:who.int', max_results=5)
    assert len(result['results']) == 1


def test_tavily_rejection_is_returned_to_agent_for_correction(monkeypatch):
    search = Mock(side_effect=BadRequestError('Invalid query'))
    monkeypatch.setenv('TAVILY_API_KEY', 'test-key')
    monkeypatch.setattr(tools, 'TavilyClient', lambda api_key: SimpleNamespace(search=search))
    result = tools.research_web.invoke({'query': 'research terms'})
    assert result['results'] == [] and result['error']
    assert 'gọi lại' in result['instruction']
