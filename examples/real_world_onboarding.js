// Sign-up check: simple lookup to confirm the name, then a real-time Receita Federal check.
// Usage: npm install express @cpfhub/sdk && CPFHUB_API_KEY=your_key node examples/real_world_onboarding.js
const express = require('express');
const { CPFHub, CPFHubError, UnprocessableEntityError, CPFHubTimeoutError } = require('@cpfhub/sdk');

const app = express();
app.use(express.json());

const cpfhub = new CPFHub({ apiKey: process.env.CPFHUB_API_KEY });

app.post('/api/onboarding/verify', async (req, res) => {
  const { cpf, birthDate } = req.body; // birthDate as DD/MM/AAAA
  if (!cpf || !birthDate) return res.status(400).json({ error: 'cpf and birthDate are required' });

  try {
    // Real-time check at Receita Federal (1.5 credits, only on success; about 1 s typical).
    const r = await cpfhub.lookupRealtime(cpf, birthDate);

    if (r.situation !== 'REGULAR') {
      // PENDENTE DE REGULARIZAÇÃO, SUSPENSA, CANCELADA, NULA or TITULAR FALECIDO
      return res.status(422).json({ approved: false, situation: r.situation });
    }

    // deathYear null is NOT proof of life; situation is the field to decide on.
    res.json({ approved: true, name: r.name, situation: r.situation, controlCode: r.controlCode });
  } catch (error) {
    if (error instanceof UnprocessableEntityError) {
      // Birth date does not match Receita Federal records (not billed).
      return res.status(422).json({ approved: false, reason: 'birth_date_mismatch' });
    }
    if (error instanceof CPFHubTimeoutError) {
      // May have completed and been billed: do not retry automatically.
      return res.status(504).json({ error: 'verification_timeout' });
    }
    if (error instanceof CPFHubError) {
      return res.status(502).json({ error: 'verification_failed', status: error.status });
    }
    throw error;
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
