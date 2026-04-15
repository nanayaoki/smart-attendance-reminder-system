const twilio = require('twilio');

function createTwilioClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;

  if (!sid || !token) {
    return null;
  }
  return twilio(sid, token);
}

async function sendLowAttendanceAlert(phone, message) {
  const client = createTwilioClient();
  if (!client) {
    return { sent: false, reason: 'Twilio credentials not configured' };
  }

  if (!phone) {
    return { sent: false, reason: 'Student phone missing' };
  }

  const from = process.env.TWILIO_WHATSAPP_FROM;
  const to = phone.startsWith('whatsapp:') ? phone : `whatsapp:${phone}`;

  try {
    const response = await client.messages.create({
      body: message,
      from,
      to
    });

    return { sent: true, sid: response.sid };
  } catch (error) {
    return { sent: false, reason: error.message };
  }
}

module.exports = {
  sendLowAttendanceAlert
};
