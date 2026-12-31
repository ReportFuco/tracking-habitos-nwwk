from pydantic import BaseModel, ConfigDict, Field, model_validator
from uuid import UUID

class SerieFuerzaResponse(BaseModel):
    id_fuerza_detalle: int
    es_calentamiento: bool
    cantidad_peso: float
    repeticiones: int
    repeticiones_negativas: int = 0

    # campos aplanados
    id_ejercicio: int | None = None
    nombre_ejercicio: str | None = None
    tipo_ejercicio: str | None = None
    subcategoria_ejercicio: str | None = None
    url_video: str | None = None
    # El peso de los ejercicios con mancuernas se anota por mancuerna; el front lo rotula
    # segun el equipamiento.
    equipamiento_ejercicio: str | None = None
    # El entreno activo pinta la miniatura y la animación de cada serie. Viajan aplanadas
    # en la serie y no se resuelven contra el catálogo en el cliente porque una serie puede
    # sobrevivir a que su ejercicio deje de estar en la lista que el front tenga cargada.
    url_imagen: str | None = None
    url_animacion: str | None = None

    # Permite al cliente reconocer una serie que ya llego aunque se perdiera la respuesta.
    client_request_id: UUID | None = None

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def flatten_ejercicio(cls, data):
        if hasattr(data, "ejercicio") and data.ejercicio:
            data = data.__dict__.copy()
            ejercicio = data.pop("ejercicio")

            data["id_ejercicio"] = ejercicio.id_ejercicio
            data["nombre_ejercicio"] = ejercicio.nombre
            subcategoria = ejercicio.subcategoria_musculo
            musculo = subcategoria.musculo if subcategoria else None

            data["tipo_ejercicio"] = musculo.nombre if musculo else None
            data["subcategoria_ejercicio"] = subcategoria.nombre if subcategoria else None
            data["url_video"] = ejercicio.url_video
            data["equipamiento_ejercicio"] = ejercicio.equipamiento
            data["url_imagen"] = ejercicio.url_imagen
            data["url_animacion"] = ejercicio.url_animacion

        return data


class SerieFuerzaCreate(BaseModel):
    id_ejercicio: int
    es_calentamiento: bool
    cantidad_peso: float
    repeticiones: int
    repeticiones_negativas: int = Field(
        0, ge=0, le=50, description="Negativas hechas al final de la serie, aparte de las repeticiones."
    )
    # La cola offline puede reenviar la misma solicitud si la respuesta se pierde; con esta
    # clave el reintento devuelve la serie ya creada en vez de duplicarla.
    client_request_id: UUID | None = Field(
        None, description="Identificador generado por el cliente para reintentos seguros."
    )
    # Sin esto la solicitud se aplica "al entreno activo", y una cola offline que sale tarde
    # puede encontrarse con otro entreno abierto (o con ninguno).
    entreno_client_request_id: UUID | None = Field(
        None,
        description=(
            "client_request_id con el que se abrió el entreno al que pertenece. Si no se "
            "envía se usa el entreno activo."
        ),
    )


class SerieFuerzaPatch(BaseModel):
    id_ejercicio: int | None = None
    es_calentamiento: bool | None = None
    cantidad_peso: float | None = None
    repeticiones: int | None = None
    repeticiones_negativas: int | None = Field(None, ge=0, le=50)
