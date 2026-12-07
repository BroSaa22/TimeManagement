from abc import ABC, abstractmethod
import logging
import aiosmtplib
from email.message import EmailMessage
from ..config import settings

class EmailSender(ABC):
    @abstractmethod
    async def send_verification_code(self, email: str, code: str, purpose: str): ...
    
    @abstractmethod
    async def send_password_reset_code(self, email: str, code: str): ...


def _build_message(email: str, code: str, purpose: str) -> EmailMessage:
    msg = EmailMessage()
    subjects = {
        "registration": "Подтверждение регистрации",
        "login": "Код для входа",
        "password_reset": "Восстановление пароля",
    }
    subject = subjects[purpose]
    msg['Subject'] = f'Chronos — {subject}'
    msg['From'] = settings.SMTP_FROM
    msg['To'] = email
    msg.set_content(
        f"{subject}\n\n"
        f"Ваш код: {code}\n"
        "Код действителен 15 минут. Если вы его не запрашивали, проигнорируйте письмо."
    )
    return msg


class MailpitSender(EmailSender):
    async def send_verification_code(self, email, code, purpose):
        msg = _build_message(email, code, purpose)
        await aiosmtplib.send(
            msg,
            hostname=settings.MAILPIT_HOST,
            port=settings.MAILPIT_PORT,
            timeout=10,
        )
    
    async def send_password_reset_code(self, email, code):
        await self.send_verification_code(email, code, 'password_reset')


class SMTPSender(EmailSender):
    async def send_verification_code(self, email, code, purpose):
        msg = _build_message(email, code, purpose)
        use_tls = settings.SMTP_PORT in {465, 2465}
        await aiosmtplib.send(
            msg,
            hostname=settings.SMTP_HOST,
            port=settings.SMTP_PORT,
            username=settings.SMTP_USER,
            password=settings.SMTP_PASSWORD,
            use_tls=use_tls,
            start_tls=not use_tls,
            timeout=10,
        )
    
    async def send_password_reset_code(self, email, code):
        await self.send_verification_code(email, code, 'password_reset')


class MockEmailSender(EmailSender):
    async def send_verification_code(self, email, code, purpose):
        logging.warning(f"[MOCK EMAIL] to={email} purpose={purpose} code={code}")
    
    async def send_password_reset_code(self, email, code):
        logging.warning(f"[MOCK EMAIL] to={email} purpose=password_reset code={code}")


def get_email_sender() -> EmailSender:
    if settings.EMAIL_PROVIDER == "mock":
        return MockEmailSender()
    if settings.EMAIL_PROVIDER == "mailpit":
        return MailpitSender()
    return SMTPSender()
