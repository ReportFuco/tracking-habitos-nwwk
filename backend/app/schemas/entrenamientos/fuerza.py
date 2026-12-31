from pydantic import BaseModel, ConfigDict, Field, model_validator
from datetime import datetime
from uuid import UUID
from .gimnasio import GimnasioSimpleResponse
from .series import SerieFuerzaResponse


class EntrenoFuerzaResponse(BaseModel):
    id_entrenamiento:int
    id_entrenamiento_fuerza: int
    estado: str
    inicio_at: datetime
    fin_at: datetime | None
    client_request_id: UUID | None = None

    nombre_gimnasio: str | None = None
    nombre_cadena: str | None = None
    comuna: str | None = None
    direccion: str | None = None
    latitud: float | None = None
    longitud: float | None = None

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def flatten_gimnasio(cls, data):
        if hasattr(data, "gimnasio") and data.gimnasio:
            data = data.__dict__.copy()
            gym = data.pop("gimnasio")

            data.update({
                "nombre_gimnasio": gym.nombre_gimnasio,
                "nombre_cadena": gym.nombre_cadena,
                "comuna": gym.comuna,
                "direccion": gym.direccion,
                "latitud": gym.latitud,
                "longitud": gym.longitud,
            })

        return data


class EntrenoFuerzaCreate(BaseModel):
    observacion:str | None = None
    id_gimnasio: int
    # La cola offline puede reenviar la misma solicitud si la respuesta se pierde; con esta
    # clave el reintento devuelve el entreno ya abierto en vez de crear uno duplicado.
    client_request_id: UUID | None = Field(
        None, description="Identificador generado por el cliente para reintentos seguros."
    )
    inicio_at: datetime | None = Field(
        None,
        description=(
            "Hora real de inicio cuando el alta se encoló sin conexión. Si no se envía se usa "
            "la hora del servidor; nunca queda en el futuro ni más de 7 días atrás."
        ),
    )

    model_config={
        "title":"Crear entreno de Fuerza"
    }


class EntrenoFuerzaCierre(BaseModel):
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
    fin_at: datetime | None = Field(
        None,
        description=(
            "Hora real de cierre cuando se encoló sin conexión. Si no se envía se usa la hora "
            "del servidor; nunca queda en el futuro ni antes del inicio."
        ),
    )


class EntrenoFuerzaSerieResponse(BaseModel):
    id_entrenamiento_fuerza: int
    estado: str
    inicio_at: datetime
    fin_at: datetime | None
    client_request_id: UUID | None = None

    nombre_gimnasio: str | None = None
    nombre_cadena: str | None = None
    comuna: str | None = None
    direccion: str | None = None
    latitud: float | None = None
    longitud: float | None = None

    series: list[SerieFuerzaResponse] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def flatten_gimnasio(cls, data):
        if hasattr(data, "gimnasio") and data.gimnasio:
            data = data.__dict__.copy()
            gym = data.pop("gimnasio")

            data.update({
                "nombre_gimnasio": gym.nombre_gimnasio,
                "nombre_cadena": gym.nombre_cadena,
                "comuna": gym.comuna,
                "direccion": gym.direccion,
                "latitud": gym.latitud,
                "longitud": gym.longitud,
            })

        return data


