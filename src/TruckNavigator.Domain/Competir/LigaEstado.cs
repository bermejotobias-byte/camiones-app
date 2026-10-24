namespace TruckNavigator.Domain.Competir;

/// <summary>
/// Un grupo de la liga de un juego en una semana (spec del 24/10/2026, §6): hasta
/// <see cref="Liga.Tamanio"/> camioneros que se arman en el correr de la semana.
/// </summary>
public sealed class LigaGrupo
{
    public Guid Id { get; set; }

    public JuegoDeCompetir Juego { get; set; }

    /// <summary>El lunes de la semana, en hora de Buenos Aires. Se guarda como texto yyyy-MM-dd.</summary>
    public DateOnly Semana { get; set; }

    /// <summary>La franja del primero que lo abrio (<see cref="Liga.Franja"/>): 0 es la de los nuevos.</summary>
    public int Franja { get; set; }

    public DateTimeOffset CreadoAt { get; set; }

    /// <summary>Cuando se calculo el cierre; nulo mientras la semana no se cerro.</summary>
    public DateTimeOffset? CerradoAt { get; set; }
}

/// <summary>
/// Un camionero en un grupo. La garantia de los 15 esta en la base y no en una consulta previa:
/// un indice unico sobre (grupo, lugar), el lugar entre 1 y <see cref="Liga.Tamanio"/>, y otro
/// sobre (juego, semana, camionero) para que nadie este en dos grupos.
/// </summary>
public sealed class LigaMiembro
{
    public Guid GrupoId { get; set; }

    public Guid DriverId { get; set; }

    /// <summary>Copia del grupo, para el indice unico (un camionero, un grupo por juego y semana).</summary>
    public JuegoDeCompetir Juego { get; set; }

    /// <summary>Copia del grupo, para el mismo indice.</summary>
    public DateOnly Semana { get; set; }

    /// <summary>El lugar dentro del grupo, de 1 a <see cref="Liga.Tamanio"/>.</summary>
    public int Lugar { get; set; }

    public DateTimeOffset EntroAt { get; set; }
}

/// <summary>
/// Lo que quedo de un miembro al cierre de la semana: el registro de la liga. Una fila por miembro
/// (clave grupo y camionero), asi calcular el cierre dos veces da lo mismo.
/// </summary>
public sealed class LigaResultado
{
    public Guid GrupoId { get; set; }

    public Guid DriverId { get; set; }

    public JuegoDeCompetir Juego { get; set; }

    public DateOnly Semana { get; set; }

    /// <summary>El puesto final, desde 1 (orden estricto: <see cref="Competir.Ordenar"/>).</summary>
    public int Puesto { get; set; }

    public long Exp { get; set; }

    /// <summary>Si ese puesto gano insignia y skin (los tres primeros de un grupo con premio).</summary>
    public bool Premiado { get; set; }

    /// <summary>Cuando vio la pantalla del cierre; nulo mientras no la vio.</summary>
    public DateTimeOffset? VistoAt { get; set; }
}
