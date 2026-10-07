// Usage: CPFHUB_API_KEY=your_key node examples/simple_lookup.js 12345678909
const { CPFHub, NotFoundError } = require('@cpfhub/sdk');

const cpfhub = new CPFHub({ apiKey: process.env.CPFHUB_API_KEY });

async function main() {
  const cpf = process.argv[2] || '12345678909';
  try {
    const person = await cpfhub.lookup(cpf); // 1 credit if found
    console.log('Name:', person.name);
    console.log('Gender:', person.gender);
    console.log('Birth date:', person.birthDate);
  } catch (error) {
    if (error instanceof NotFoundError) console.log('CPF not found (not billed)');
    else console.error('Error:', error.status, error.message);
  }
}

main();
