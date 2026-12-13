from dataclasses import dataclass
import math
import re
from opensearchpy import OpenSearch
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import DocumentChunk
from app.services.embeddings import get_embedding_provider

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
    "in", "is", "it", "of", "on", "or", "that", "the", "to", "was", "were", "what",
    "when", "where", "which", "who", "why", "will", "with", "how", "can", "does", "do",
}


def tokenize(text: str) -> list[str]:
    return [
        tok
        for tok in re.sub(r"[^a-z0-9\s-]", " ", text.lower()).split()
        if len(tok) >= 2 and tok not in STOPWORDS
    ]


@dataclass
class RetrievedChunk:
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    content: str
    token_estimate: int
    score: float


class OpenSearchVectorStore:
    """Local Docker Compose OpenSearch k-NN index with honest BM25 lexical fallback."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.embedder = get_embedding_provider(settings.embedding_model)
        self._os_client: OpenSearch | None = None
        if settings.opensearch_url:
            try:
                client = OpenSearch(hosts=[settings.opensearch_url], use_ssl=False, verify_certs=False)
                if client.ping():
                    self._os_client = client
                    self._ensure_index()
            except Exception:
                self._os_client = None

    @property
    def active_mode(self) -> str:
        if self._os_client is not None and self.embedder.is_available:
            return "opensearch_knn"
        return "lexical_bm25"

    def _ensure_index(self) -> None:
        if self._os_client is None:
            return
        idx = self.settings.opensearch_index
        if not self._os_client.indices.exists(index=idx):
            self._os_client.indices.create(
                index=idx,
                body={
                    "settings": {"index": {"knn": True}},
                    "mappings": {
                        "properties": {
                            "user_id": {"type": "keyword"},
                            "document_id": {"type": "keyword"},
                            "filename": {"type": "keyword"},
                            "page_number": {"type": "integer"},
                            "chunk_index": {"type": "integer"},
                            "content": {"type": "text"},
                            "embedding": {"type": "knn_vector", "dimension": 384},
                        }
                    },
                },
            )

    def index_chunks(self, chunks: list[DocumentChunk]) -> None:
        if self._os_client is None or not self.embedder.is_available or not chunks:
            return
        vectors = self.embedder.embed_texts([c.content for c in chunks])
        if not vectors:
            return
        for chunk, vec in zip(chunks, vectors):
            self._os_client.index(
                index=self.settings.opensearch_index,
                id=chunk.id,
                body={
                    "user_id": chunk.user_id,
                    "document_id": chunk.document_id,
                    "filename": chunk.filename,
                    "page_number": chunk.page_number,
                    "chunk_index": chunk.chunk_index,
                    "content": chunk.content,
                    "embedding": vec,
                },
                refresh=True,
            )

    def delete_document_vectors(self, user_id: str, document_id: str) -> None:
        if self._os_client is None:
            return
        try:
            self._os_client.delete_by_query(
                index=self.settings.opensearch_index,
                body={
                    "query": {
                        "bool": {
                            "must": [
                                {"term": {"user_id": user_id}},
                                {"term": {"document_id": document_id}},
                            ]
                        }
                    }
                },
                refresh=True,
            )
        except Exception:
            pass

    def search_for_user(
        self,
        db: Session,
        *,
        user_id: str,
        query: str,
        top_k: int,
        document_ids: list[str] | None = None,
    ) -> tuple[list[RetrievedChunk], str]:
        if self._os_client is not None and self.embedder.is_available:
            q_vecs = self.embedder.embed_texts([query])
            if q_vecs:
                filters: list[dict] = [{"term": {"user_id": user_id}}]
                if document_ids:
                    filters.append({"terms": {"document_id": document_ids}})
                resp = self._os_client.search(
                    index=self.settings.opensearch_index,
                    body={
                        "size": top_k,
                        "query": {
                            "bool": {
                                "must": [{"knn": {"embedding": {"vector": q_vecs[0], "k": top_k}}}],
                                "filter": filters,
                            }
                        },
                    },
                )
                hits = resp.get("hits", {}).get("hits", [])
                return [
                    RetrievedChunk(
                        chunk_id=h["_id"],
                        document_id=h["_source"]["document_id"],
                        filename=h["_source"]["filename"],
                        page_number=h["_source"]["page_number"],
                        chunk_index=h["_source"]["chunk_index"],
                        content=h["_source"]["content"],
                        token_estimate=max(1, len(h["_source"]["content"]) // 4),
                        score=round(float(h.get("_score", 0.0)), 4),
                    )
                    for h in hits
                ], "opensearch_knn"

        # Honest BM25 lexical fallback scoped strictly by user_id
        stmt = db.query(DocumentChunk).filter(DocumentChunk.user_id == user_id)
        if document_ids:
            stmt = stmt.filter(DocumentChunk.document_id.in_(document_ids))
        chunks = stmt.all()
        if not chunks:
            return [], "lexical_bm25"

        q_tokens = list(dict.fromkeys(tokenize(query)))
        if not q_tokens:
            return [], "lexical_bm25"

        doc_tokens = [tokenize(c.content) for c in chunks]
        total_docs = len(chunks)
        avg_len = sum(len(t) for t in doc_tokens) / max(1, total_docs)
        df = {qt: sum(1 for dt in doc_tokens if qt in dt) for qt in q_tokens}

        k1, b = 1.5, 0.75
        scored: list[RetrievedChunk] = []
        lower_q = query.lower()

        for chunk, dt in zip(chunks, doc_tokens):
            d_len = max(1, len(dt))
            tf_map: dict[str, int] = {}
            for tok in dt:
                tf_map[tok] = tf_map.get(tok, 0) + 1
            bm25 = 0.0
            matched = 0
            for qt in q_tokens:
                tf = tf_map.get(qt, 0)
                if tf == 0:
                    continue
                matched += 1
                idf = math.log(1 + (total_docs - df[qt] + 0.5) / (df[qt] + 0.5))
                bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d_len / max(1.0, avg_len))))

            if matched == 0:
                continue
            coverage = matched / len(q_tokens)
            phrase_boost = 0.25 if len(lower_q) >= 6 and lower_q in chunk.content.lower() else 0.0
            bm25_norm = 1.0 - math.exp(-bm25 / 2.2)
            score = round(min(1.0, 0.55 * coverage + 0.45 * bm25_norm + phrase_boost), 4)
            scored.append(
                RetrievedChunk(
                    chunk_id=chunk.id,
                    document_id=chunk.document_id,
                    filename=chunk.filename,
                    page_number=chunk.page_number,
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    token_estimate=chunk.token_estimate,
                    score=score,
                )
            )

        scored.sort(key=lambda item: item.score, reverse=True)
        return scored[:top_k], "lexical_bm25"
