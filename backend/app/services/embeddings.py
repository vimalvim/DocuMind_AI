from functools import lru_cache


class EmbeddingProvider:
    """Free local sentence-transformers embedding provider with transparent availability check."""

    def __init__(self, model_name: str) -> None:
        self.model_name = model_name
        self._model = None
        self._available = False
        try:
            from sentence_transformers import SentenceTransformer  # type: ignore

            self._model = SentenceTransformer(model_name)
            self._available = True
        except Exception:
            self._available = False

    @property
    def is_available(self) -> bool:
        return self._available

    def embed_texts(self, texts: list[str]) -> list[list[float]] | None:
        if not self._available or self._model is None:
            return None
        vectors = self._model.encode(texts, normalize_embeddings=True)
        return [vec.tolist() for vec in vectors]


@lru_cache
def get_embedding_provider(model_name: str) -> EmbeddingProvider:
    return EmbeddingProvider(model_name)
