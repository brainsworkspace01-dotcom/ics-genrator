require('dotenv').config();
const express = require('express');
const axios = require('axios');

const app = express();
app.use(express.json());

/**
 * 🔴 ENV CHECK
 */
const BASE_URL = process.env.BASE_URL;
const OBJECT_TYPE = process.env.HUBSPOT_OBJECT_ID;
const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;

if (!BASE_URL || !OBJECT_TYPE || !HUBSPOT_TOKEN) {
  console.error("❌ Missing ENV variables");
  process.exit(1);
}

console.log("👉 OBJECT_TYPE:", OBJECT_TYPE);
console.log("👉 TOKEN LOADED:", HUBSPOT_TOKEN ? "YES" : "NO");


/**
 * 🧠 STATUS MAP
 */
const STATUS_MAP = {
  scheduled: "Scheduled",
  confirmed: "Scheduled",
  completed: "Completed",
  rescheduled: "Rescheduled",
  cancelled: "Cancelled",
  "no-show": "No-show"
};


/**
 * 🔹 DATE FORMATTER
 */
const formatDate = (date) => {
  const d = new Date(Number(date));
  if (!date || isNaN(d.getTime())) return null;
  return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
};


/**
 * 🟢 HOME ROUTE (FIX FOR "Cannot GET /")
 */
app.get("/", (req, res) => {
  res.send("🚀 ICS + HubSpot Server is running");
});


/**
 * 🔵 WEBHOOK
 */
app.post('/webhook/appointment', async (req, res) => {
  try {
    console.log("🔥 WEBHOOK HIT");

    const data = req.body;

    const appointmentId = data.appointmentId;
    const startTime = data.startTime;
    const endTime = data.endTime;

    if (!appointmentId) {
      return res.status(400).json({ error: "Missing appointmentId" });
    }

    const title = data.appointmentName || "Medical Appointment";
    const location = data.location || "Clinic";

    const status =
      STATUS_MAP[(data.status || "scheduled").toLowerCase()] || "Scheduled";

    const formattedStart = formatDate(startTime);
    const formattedEnd = formatDate(endTime);

    if (!formattedStart || !formattedEnd) {
      return res.status(400).json({ error: "Invalid date format" });
    }

    /**
     * 🔵 ICS URL
     */
    const icsUrl =
      `${BASE_URL}/ics/${appointmentId}` +
      `?start=${startTime}&end=${endTime}` +
      `&title=${encodeURIComponent(title)}` +
      `&location=${encodeURIComponent(location)}` +
      `&status=${status.toLowerCase()}`;

    /**
     * 🔥 HUBSPOT UPDATE
     */
    try {
      await axios.patch(
        `https://api.hubapi.com/crm/v3/objects/${OBJECT_TYPE}/${appointmentId}`,
        {
          properties: {
            cus_heuro_appointment_ics_link: icsUrl,
            cus_heuro_appointment_status: status
          }
        },
        {
          headers: {
            Authorization: `Bearer ${HUBSPOT_TOKEN}`,
            "Content-Type": "application/json"
          }
        }
      );

      console.log("✅ HubSpot updated");
    } catch (hubErr) {
      console.error("❌ HubSpot Error:", hubErr.response?.data || hubErr.message);
    }

    res.json({
      success: true,
      appointmentId,
      status,
      icsUrl
    });

  } catch (err) {
    console.error("❌ WEBHOOK ERROR:", err.message);
    res.status(500).json({ error: err.message });
  }
});


/**
 * 🔵 ICS GENERATOR
 */
app.get('/ics/:id', (req, res) => {
  try {
    const id = req.params.id;

    const start = req.query.start;
    const end = req.query.end;
    const title = req.query.title || "Medical Appointment";
    const location = req.query.location || "Clinic";
    const status = (req.query.status || "scheduled").toLowerCase();

    const formattedStart = formatDate(start);
    const formattedEnd = formatDate(end);

    if (!formattedStart || !formattedEnd) {
      return res.status(400).send("Invalid date");
    }

    const isCancelled = status === "cancelled";

    const icsContent = `BEGIN:VCALENDAR
VERSION:2.0
METHOD:${isCancelled ? "CANCEL" : "REQUEST"}
BEGIN:VEVENT
UID:${id}
DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z
SUMMARY:${isCancelled ? "❌ CANCELLED - " + title : title}
DTSTART:${formattedStart}
DTEND:${formattedEnd}
LOCATION:${location}
STATUS:${isCancelled ? "CANCELLED" : "CONFIRMED"}
SEQUENCE:${isCancelled ? 2 : 0}
END:VEVENT
END:VCALENDAR`;

    res.setHeader("Content-Type", "text/calendar");
    res.setHeader("Content-Disposition", "inline; filename=appointment.ics");

    res.send(icsContent);

  } catch (err) {
    console.error("ICS ERROR:", err.message);
    res.status(500).send("Error generating ICS");
  }
});


/**
 * 🔵 SERVER START
 */
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Server running on port ${PORT}`);
});