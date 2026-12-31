from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError
from app.auth.fastapi_users import current_user_or_api_key
from app.db.session import get_db
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from datetime import datetime, timedelta, timezone
from app.notifications.service import (
    cancel_training_reminders,
    schedule_training_reminders,
)
from app.schemas.entrenamientos import (
    EntrenoFuerzaResponse,
    EntrenoFuerzaCreate,
    EntrenoFuerzaCierre,
    EntrenoFuerzaSerieResponse
)
from app.models import (
    EntrenamientoFuerza, 
    Entrenamiento,
    Usuario,
    Gimnasio,
    EnumTipoEntrenamiento as TipoEntreno,
    EnumEstadoEntrenamiento as EstadoEntreno,
    SerieFuerza,
    Ejercicios,
    SubcategoriaMusculo,
)


router = APIRouter(prefix="/fuerza", tags=["Entrenamientos · Fuerza"])


# Lo mas que puede esperar un alta en la cola offline antes de que el cache persistido la
# descarte (maxAge del persister en el frontend).
_ATRASO_MAXIMO_COLA = timedelta(days=7)


def _hora_del_cliente(valor: datetime | None, ahora: datetime) -> datetime:
    """Hora que trae un alta encolada sin conexion, acotada a lo creible.

    Si no viene, manda la del servidor. Un reloj de telefono adelantado no puede dejar una
    sesion en el futuro, y una fecha absurda en el pasado se acota en vez de rechazarse: el
    alta ya viajo horas en la cola y rechazarla seria perderla.
    """
    if valor is None:
        return ahora
    if valor.tzinfo is None:
        valor = valor.replace(tzinfo=timezone.utc)
    return min(max(valor, ahora - _ATRASO_MAXIMO_COLA), ahora)


async def obtener_usuario_actual(user, db: AsyncSession) -> Usuario:
    usuario = await db.scalar(
        select(Usuario).where(Usuario.auth_user_id == user.id)
    )
    if not usuario:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Perfil de usuario no encontrado."
        )
    return usuario

@router.get(
    "/",
    summary="Obtener entrenamientos de fuerza del Usuario",
    description="Obtiene las sesiones de fuerza realizadas por el usuario",
    response_model=list[EntrenoFuerzaResponse],
    status_code=status.HTTP_200_OK
)
async def obtener_entrenamientos_usuario(
    db: AsyncSession = Depends(get_db),
    user = Depends(current_user_or_api_key)
):
    usuario = await obtener_usuario_actual(user, db)

    entreno_fuerza = (
        await db.execute(
                select(EntrenamientoFuerza)
                .join(Entrenamiento)
                .where(Entrenamiento.id_usuario == usuario.id_usuario)
                .options(selectinload(EntrenamientoFuerza.gimnasio))
        )
    ).scalars().all()

    return entreno_fuerza


@router.get(
    path="/activo",
    summary="Ver entrenamiento activo",
    response_model=EntrenoFuerzaSerieResponse,
    description="Devuelve el Entrenamiento activo, mostrando las series realizadas e información relevante",
    status_code=status.HTTP_200_OK
)
async def obtener_entrenamiento_activo(
    user = Depends(current_user_or_api_key), 
    db:AsyncSession = Depends(get_db)
):
    usuario = await obtener_usuario_actual(user, db)
    
    entreno_activo = (
        await db.execute(
            select(EntrenamientoFuerza)
            .join(Entrenamiento)
            .where(
                Entrenamiento.id_usuario == usuario.id_usuario,
                EntrenamientoFuerza.estado == EstadoEntreno.ACTIVO
            )
            .options(
                selectinload(EntrenamientoFuerza.gimnasio),
                selectinload(EntrenamientoFuerza.series)
                    .selectinload(SerieFuerza.ejercicio)
                    .selectinload(Ejercicios.subcategoria_musculo)
                    .selectinload(SubcategoriaMusculo.musculo)
            )
        )
    ).scalar_one_or_none()

    if not entreno_activo:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail=f"Usuario sin sessiones activas."
        )

    return entreno_activo

@router.get(
    path="/{id_entrenamiento_fuerza}",
    summary="Obtener detalle del entrenamiento de Fuerza",
    response_model=EntrenoFuerzaSerieResponse,
    description="Se obtiene el detalle del entrenamiento en especifico, retornando los detalles generales como series, lugar de entreno entre otros",
    status_code=status.HTTP_200_OK
)
async def obtener_detalle_entreno_fuerza(
    id_entrenamiento_fuerza:int,
    db: AsyncSession = Depends(get_db),
    user = Depends(current_user_or_api_key)
):
    usuario = await obtener_usuario_actual(user, db)

    query_entreno_fuerza = (
        await db.execute(
            select(EntrenamientoFuerza)
            .join(Entrenamiento)
            .where(
                EntrenamientoFuerza.id_entrenamiento_fuerza == id_entrenamiento_fuerza,
                Entrenamiento.id_usuario == usuario.id_usuario
            )
            .options(
                selectinload(EntrenamientoFuerza.gimnasio),
                selectinload(EntrenamientoFuerza.series)
                    .selectinload(SerieFuerza.ejercicio)
                    .selectinload(Ejercicios.subcategoria_musculo)
                    .selectinload(SubcategoriaMusculo.musculo)
            )
        )
    ).scalar_one_or_none()

    if not query_entreno_fuerza:
        raise HTTPException(
            status_code=404,
            detail="Entrenamiento no encontrado"
        )

    return query_entreno_fuerza


@router.post(
    path="/",
    response_model=EntrenoFuerzaResponse,
    summary="Iniciar entrenamiento de Fuerza",
    description="Inicia una sesión de entrenamiento para poder ingresar las series de entrenamientos",
    status_code=201
)
async def activar_entrenamiento(
    data:EntrenoFuerzaCreate,
    user = Depends(current_user_or_api_key),
    db: AsyncSession = Depends(get_db)
):
    usuario = await obtener_usuario_actual(user, db)

    # La cola offline puede reenviar la misma solicitud si la respuesta se pierde. El
    # identificador del cliente convierte ese reintento en una lectura del entreno ya
    # abierto, evitando crear una sesion duplicada.
    if data.client_request_id is not None:
        entreno_existente = await db.scalar(
            select(EntrenamientoFuerza)
            .where(EntrenamientoFuerza.client_request_id == data.client_request_id)
            .options(
                selectinload(EntrenamientoFuerza.gimnasio),
                selectinload(EntrenamientoFuerza.entrenamiento),
            )
        )
        if entreno_existente is not None:
            if entreno_existente.entrenamiento.id_usuario != usuario.id_usuario:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="El identificador de la solicitud ya fue utilizado.",
                )
            return entreno_existente

    # Serializa los inicios del mismo usuario para que dos taps simultaneos no creen
    # dos entrenamientos activos antes de que alguno sea visible para el otro.
    await db.execute(
        select(Usuario.id_usuario)
        .where(Usuario.id_usuario == usuario.id_usuario)
        .with_for_update()
    )
    
    existe = (
        await db.execute(
            select(EntrenamientoFuerza)
            .join(Entrenamiento)
            .where(
                Entrenamiento.id_usuario == usuario.id_usuario,
                EntrenamientoFuerza.estado == EstadoEntreno.ACTIVO
            )
        )
    ).scalar_one_or_none()

    if existe:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe un entrenamiento de fuerza activo"
        )

    gimnasio = await db.scalar(
        select(Gimnasio).where(
            Gimnasio.id_gimnasio == data.id_gimnasio,
            Gimnasio.activo.is_(True)
        )
    )
    if not gimnasio:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Gimnasio no encontrado o inactivo."
        )

    entreno = Entrenamiento(
        id_usuario=usuario.id_usuario,
        tipo_entrenamiento=TipoEntreno.FUERZA,
        observacion=data.observacion
    )
    db.add(entreno)
    await db.flush()

    entreno_fuerza = EntrenamientoFuerza(
        id_entrenamiento=entreno.id_entrenamiento,
        id_gimnasio=data.id_gimnasio,
        inicio_at=_hora_del_cliente(data.inicio_at, datetime.now(timezone.utc)),
        client_request_id=data.client_request_id,
    )

    db.add(entreno_fuerza)

    try:
        await db.flush()
    except IntegrityError:
        # Dos requests con la misma clave llegaron a la vez: la restriccion unica gano la
        # carrera, asi que se descarta este intento y se devuelve el que sí se guardo.
        await db.rollback()
        if data.client_request_id is None:
            raise
        entreno_fuerza = await db.scalar(
            select(EntrenamientoFuerza)
            .where(EntrenamientoFuerza.client_request_id == data.client_request_id)
            .options(selectinload(EntrenamientoFuerza.gimnasio))
        )
        if entreno_fuerza is None:
            raise
        return entreno_fuerza

    schedule_training_reminders(db, entreno_fuerza)
    await db.flush()

    entreno_fuerza = (
        await db.execute(
            select(EntrenamientoFuerza)
            .where(
                EntrenamientoFuerza.id_entrenamiento_fuerza
                == entreno_fuerza.id_entrenamiento_fuerza
            )
            .options(selectinload(EntrenamientoFuerza.gimnasio))
        )
    ).scalar_one()

    return entreno_fuerza


@router.patch(
    path="/activo/cerrar",
    response_model=EntrenoFuerzaResponse
)
async def finalizar_sesion_fuerza(
    data: EntrenoFuerzaCierre | None = Body(default=None),
    user = Depends(current_user_or_api_key),
    db:AsyncSession=Depends(get_db)
):
    usuario = await obtener_usuario_actual(user, db)
    # Se captura como valor plano: si el flush de abajo revierte, el objeto ORM queda
    # expirado y volver a tocarlo dispararia un lazy-load sincrono invalido en async.
    id_usuario = usuario.id_usuario
    client_request_id = data.client_request_id if data else None
    fin_cliente = data.fin_at if data else None

    # Reintentar el cierre tras perder la respuesta no debe fallar ni reabrir nada: si esta
    # clave ya cerro una sesion, se devuelve tal cual quedo la primera vez.
    if client_request_id is not None:
        ya_cerrado = await db.scalar(
            select(EntrenamientoFuerza)
            .join(Entrenamiento)
            .where(
                EntrenamientoFuerza.cierre_client_request_id == client_request_id,
                Entrenamiento.id_usuario == id_usuario,
            )
            .options(selectinload(EntrenamientoFuerza.gimnasio))
        )
        if ya_cerrado is not None:
            return ya_cerrado

    # Con la clave del entreno se cierra ese y no "el que este activo": un cierre que salio
    # tarde de la cola no puede cerrar una sesion posterior.
    clave_entreno = data.entreno_client_request_id if data else None
    cual = (
        EntrenamientoFuerza.client_request_id == clave_entreno
        if clave_entreno is not None
        else EntrenamientoFuerza.estado == EstadoEntreno.ACTIVO
    )

    entreno_activo = (
        await db.execute(
            select(EntrenamientoFuerza)
            .where(
                EntrenamientoFuerza.entrenamiento.has(
                    Entrenamiento.id_usuario == id_usuario
                ),
                cual,
            ).options(
                selectinload(EntrenamientoFuerza.gimnasio)
            )

        )
    ).scalar_one_or_none()

    if not entreno_activo:
        raise HTTPException(
            status_code=404,
            detail="No tienes sesiones activas."
        )

    # Ya cerrado desde otro lado: se conserva la hora de cierre que tenia.
    if entreno_activo.estado == EstadoEntreno.CERRADO:
        return entreno_activo

    entreno_activo.estado = EstadoEntreno.CERRADO
    # El cierre nunca antes del inicio: el inicio pudo ponerlo el servidor y el cierre el
    # reloj del telefono.
    entreno_activo.fin_at = max(
        _hora_del_cliente(fin_cliente, datetime.now(timezone.utc)),
        entreno_activo.inicio_at,
    )
    entreno_activo.cierre_client_request_id = client_request_id
    await cancel_training_reminders(
        db,
        entreno_activo.id_entrenamiento_fuerza,
    )

    try:
        await db.flush()
    except IntegrityError:
        # Otro reintento con la misma clave gano la carrera y ya cerro la sesion.
        await db.rollback()
        if client_request_id is None:
            raise
        ya_cerrado = await db.scalar(
            select(EntrenamientoFuerza)
            .join(Entrenamiento)
            .where(
                EntrenamientoFuerza.cierre_client_request_id == client_request_id,
                Entrenamiento.id_usuario == id_usuario,
            )
            .options(selectinload(EntrenamientoFuerza.gimnasio))
        )
        if ya_cerrado is None:
            raise
        return ya_cerrado

    await db.refresh(entreno_activo)

    return EntrenoFuerzaResponse.model_validate(entreno_activo)
