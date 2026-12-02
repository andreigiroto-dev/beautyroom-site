/**
 * ============================================================================
 * GOOGLE APPS SCRIPT - BEAUTY ROOM (SINCRONIZAÇÃO BIDIRECIONAL GOOGLE AGENDA)
 * ============================================================================
 * Versão endurecida com validações de segurança:
 *  - Validação estrita de data (YYYY-MM-DD) e horário (HH:MM)
 *  - Limite de duração (0.25h a 8h) contra bloqueio abusivo (Calendar DoS)
 *  - Sanitização e limite de caracteres em todos os campos de texto
 *  - Verificação de conflito no servidor antes de criar novo evento
 * ============================================================================
 */

const CALENDAR_ID = "primary";

function sanitizeField(val, maxLen) {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, maxLen);
}

function isValidIsoDate(dateStr) {
  return typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

function isValidTimeStr(timeStr) {
  return typeof timeStr === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

/**
 * 1. GET: Consulta horários ocupados para uma data
 * Parâmetros esperados: ?action=getBusySlots&date=YYYY-MM-DD
 */
function doGet(e) {
  try {
    const params = e && e.parameter ? e.parameter : {};
    const action = params.action || "ping";
    const dateStr = params.date;

    if (action === "getBusySlots" && dateStr) {
      if (!isValidIsoDate(dateStr)) {
        return createJsonResponse({
          status: "error",
          message: "Formato de data inválido."
        });
      }
      const busySlots = getCalendarEventsForDate(dateStr);
      return createJsonResponse({
        status: "success",
        date: dateStr,
        busySlots: busySlots
      });
    }

    return createJsonResponse({
      status: "online",
      message: "API Google Calendar Beauty Room ativa."
    });
  } catch (error) {
    return createJsonResponse({
      status: "error",
      message: "Erro ao consultar agenda."
    });
  }
}

/**
 * 2. POST: Registra novo agendamento vindo do site
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({ status: "error", message: "Payload ausente." });
    }

    const data = JSON.parse(e.postData.contents);

    if (!isValidIsoDate(data.date) || !isValidTimeStr(data.time)) {
      return createJsonResponse({ status: "error", message: "Data ou horário inválido." });
    }

    const clientName = sanitizeField(data.clientName, 60);
    const clientPhone = sanitizeField(data.clientPhone, 20);
    const serviceName = sanitizeField(data.serviceName, 160);
    const clientNotes = sanitizeField(data.clientNotes, 200);
    const priceTotal = sanitizeField(String(data.priceTotal || ""), 20);
    const sinalValue = sanitizeField(String(data.sinalValue || ""), 20);
    const balanceValue = sanitizeField(String(data.balanceValue || ""), 20);

    if (clientName.length < 2 || serviceName.length < 2) {
      return createJsonResponse({ status: "error", message: "Dados obrigatórios incompletos." });
    }

    const calendar = CalendarApp.getCalendarById(CALENDAR_ID) || CalendarApp.getDefaultCalendar();

    const dateParts = data.date.split("-");
    const timeParts = data.time.split(":");
    const year = parseInt(dateParts[0], 10);
    const month = parseInt(dateParts[1], 10) - 1;
    const day = parseInt(dateParts[2], 10);
    const hours = parseInt(timeParts[0], 10);
    const minutes = parseInt(timeParts[1], 10);

    // Clamp de duração entre 15min e 8h (proteção contra bloqueio abusivo da agenda)
    const rawDuration = parseFloat(data.durationHours);
    const durationHours = isNaN(rawDuration) ? 2.0 : Math.min(8.0, Math.max(0.25, rawDuration));

    const startTime = new Date(year, month, day, hours, minutes, 0);
    const endTime = new Date(startTime.getTime() + durationHours * 60 * 60 * 1000);

    // Verifica no servidor se já existe evento conflitante no intervalo
    const overlapping = calendar.getEvents(startTime, endTime);
    if (overlapping && overlapping.length > 0) {
      return createJsonResponse({
        status: "conflict",
        message: "Horário já ocupado na agenda."
      });
    }

    const title = `[Beauty Room] ${serviceName} - ${clientName}`;
    const description =
      `✦ AGENDAMENTO CONFIRMADO - BEAUTY ROOM ✦\n\n` +
      `Cliente: ${clientName}\n` +
      `WhatsApp: ${clientPhone}\n` +
      `Procedimento(s): ${serviceName}\n` +
      `Duração Estimada: ${durationHours}h\n` +
      `Valor Total: R$ ${priceTotal}\n` +
      `Sinal Pago (30%): R$ ${sinalValue}\n` +
      `Saldo no Dia: R$ ${balanceValue}\n` +
      (clientNotes ? `Observações: ${clientNotes}\n` : "") +
      `\nOrigem: Site Beauty Room (Agendamento Automático)`;

    const event = calendar.createEvent(title, startTime, endTime, {
      description: description
    });

    try {
      event.setColor("5");
    } catch (cErr) { }

    return createJsonResponse({
      status: "success",
      eventId: event.getId(),
      message: "Horário reservado com sucesso no Google Calendar."
    });
  } catch (error) {
    return createJsonResponse({
      status: "error",
      message: "Não foi possível registrar o agendamento."
    });
  }
}

/**
 * Retorna apenas intervalos ocupados (sem vazar títulos/dados pessoais de outras clientes!)
 */
function getCalendarEventsForDate(dateStr) {
  const calendar = CalendarApp.getCalendarById(CALENDAR_ID) || CalendarApp.getDefaultCalendar();
  const parts = dateStr.split("-");
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  const startOfDay = new Date(year, month, day, 0, 0, 0);
  const endOfDay = new Date(year, month, day, 23, 59, 59);

  const events = calendar.getEvents(startOfDay, endOfDay);
  const busySlots = [];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.isAllDayEvent()) {
      busySlots.push({
        allDay: true,
        startHour: "00:00",
        endHour: "23:59",
        startMinutes: 0,
        endMinutes: 1440
      });
    } else {
      const s = ev.getStartTime();
      const e = ev.getEndTime();

      const sH = Utilities.formatDate(s, "America/Sao_Paulo", "HH:mm");
      const eH = Utilities.formatDate(e, "America/Sao_Paulo", "HH:mm");
      const sMin = s.getHours() * 60 + s.getMinutes();
      const eMin = e.getHours() * 60 + e.getMinutes();

      busySlots.push({
        allDay: false,
        startHour: sH,
        endHour: eH,
        startMinutes: sMin,
        endMinutes: eMin
      });
    }
  }

  return busySlots;
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
