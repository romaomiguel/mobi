// Cria um certificado só para testar no celular pela rede de casa (https libera o microfone).
// Uso: npm run certificado  (precisa do openssl, que vem com o Git para Windows)
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";

const ips = Object.values(networkInterfaces()).flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
const nomes = ["DNS:localhost", "IP:127.0.0.1", ...ips.map((ip) => `IP:${ip}`)];

mkdirSync(".certificado", { recursive: true });
writeFileSync(".certificado/config.cnf", `[req]
distinguished_name=dn
x509_extensions=ext
prompt=no
[dn]
CN=Mobi teste local
[ext]
subjectAltName=${nomes.join(",")}
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
`);
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365",
  "-keyout", ".certificado/chave.pem", "-out", ".certificado/cert.pem", "-config", ".certificado/config.cnf"], { stdio: "inherit" });
console.log(`Certificado criado para: ${nomes.join(", ")}`);
