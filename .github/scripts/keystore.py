"""Постоянный ключ подписи APK из одной секретной фразы (секрет ANDROID_SIGNING_SEED).

Ключ RSA и сертификат выводятся из фразы детерминированно, поэтому каждая сборка
подписывается одним и тем же ключом и обновления ставятся поверх без удаления.
Использование: python keystore.py <выход.p12>; фраза в переменной ANDROID_SIGNING_SEED.
Печатает пароль хранилища (тоже выводится из фразы).
"""
import datetime, hashlib, os, sys
from Crypto.PublicKey import RSA
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

seed = os.environ['ANDROID_SIGNING_SEED'].encode()
if len(seed) < 12:
    sys.exit('ANDROID_SIGNING_SEED слишком короткая (нужно 12+ символов)')


class Stream:
    """Детерминированный поток байтов из фразы (SHAKE-256 в режиме счётчика)."""
    def __init__(self, s):
        self.s, self.n = s, 0

    def __call__(self, k):
        out = b''
        while len(out) < k:
            out += hashlib.shake_256(self.s + self.n.to_bytes(8, 'big')).digest(64)
            self.n += 1
        return out[:k]


key = RSA.generate(2048, randfunc=Stream(b'scrapoperator-rsa|' + seed))
priv = serialization.load_pem_private_key(key.export_key('PEM'), password=None)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'ScrapOperator'), x509.NameAttribute(NameOID.ORGANIZATION_NAME, 'meweryk')])
cert = (
    x509.CertificateBuilder()
    .subject_name(name).issuer_name(name)
    .public_key(priv.public_key())
    .serial_number(int.from_bytes(hashlib.sha256(b'serial|' + seed).digest()[:16], 'big') >> 1)
    .not_valid_before(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc))
    .not_valid_after(datetime.datetime(2076, 1, 1, tzinfo=datetime.timezone.utc))
    .sign(priv, hashes.SHA256())
)
pw = hashlib.sha256(b'storepass|' + seed).hexdigest()[:32]
data = pkcs12.serialize_key_and_certificates(b'scrapoperator', priv, cert, None, serialization.BestAvailableEncryption(pw.encode()))
open(sys.argv[1], 'wb').write(data)
print(pw)
print('SHA-256 сертификата:', cert.fingerprint(hashes.SHA256()).hex(), file=sys.stderr)
