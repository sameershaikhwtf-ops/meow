"""
Telegram voice-chat adapter contract.

Implement this with a supported MTProto + PyTgCalls stack and secure server-side
sessions. Never send raw microphone chunks from AI mode to Telegram.
"""
class TelegramVoiceAdapter:
    def __init__(self):
        self.configured = False

    async def publish_converted_pcm(self, account_ids, chat, pcm_bytes, sample_rate=48000):
        if not self.configured:
            raise RuntimeError(
                "Telegram audio output is not configured. Connect authorized "
                "server-side Telegram sessions and a voice-chat audio publisher."
            )
        # TODO: publish pcm_bytes to the selected voice chat using PyTgCalls.
        # This method must accept ONLY converted PCM from the conversion provider.
        raise NotImplementedError("Configure the PyTgCalls audio publisher.")
