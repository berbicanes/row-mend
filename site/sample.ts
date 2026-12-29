export const sample = `Customer export, spring;;;;;
;;;;;
Customer Name;E-Mail Address;Signup;Spend (EUR);Subscription;Newsletter?
Amra Hodžić;amra@example.com;03/04/2025;1.234;Pro;yes
Jonas Weber;jonas.weber@example;07/02/2025;2.150;Pro;no
Chloé Martin;chloe@example.com;11/05/2025;980;Premum;yes
Ravi Patel;ravi@example.com;02/09/2025;4.075;Premum;yes
;info@example.com;05/06/2025;310;Free;no
Sofia Rossi;sofia@example.com;09/01/2025;n/a;Free;yes
Liam Murphy;liam@example.com;12/03/2025;1.890;Team;no
Amra Hodzic;amra@example.com;03/04/2025;1.234;Pro;yes
Noor de Vries;noor@example.com;06/08/2025;640;Premum;no
Mateo García;mateo@example.com;10/10/2025;5.320;Team;yes
`
export const sampleFile = () => new File([sample], 'customers.csv', { type: 'text/csv' })

export function largeFile() {
  const plans = ['Free', 'Pro', 'Team']
  const lines = ['Full name,Email,Customer since,Yearly spend,Plan,Newsletter']
  for (let i = 1; i <= 50_000; i++) {
    const date = new Date(Date.UTC(2020, 0, 1 + (i % 1800))).toISOString().slice(0, 10)
    lines.push(`Customer ${i},${i % 9973 === 0 ? 'missing' : `customer${i}@example.com`},${date},${(i * 37) % 9000}.50,${plans[i % 3]},${i % 2 ? 'yes' : 'no'}`)
  }
  return new File([lines.join('\n')], '50000-customers.csv', { type: 'text/csv' })
}
