package expo.modules.suidictation

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SuiDictationModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var activeId: String? = null

  override fun definition() = ModuleDefinition {
    Name("SuiDictation")
    Events("onDictation")

    AsyncFunction("supportsLocal") { language: String, promise: Promise ->
      val context = appContext.reactContext
      if (
        context == null ||
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
        !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
      ) {
        promise.resolve(false)
        return@AsyncFunction
      }

      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        promise.resolve(true)
        return@AsyncFunction
      }

      val probe = try {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      } catch (_: RuntimeException) {
        promise.resolve(false)
        return@AsyncFunction
      }
      var pending = true
      fun finish(supported: Boolean) {
        if (!pending) return
        pending = false
        probe.destroy()
        promise.resolve(supported)
      }
      val timeout = Runnable { finish(false) }
      main.postDelayed(timeout, 1800)
      try {
        probe.checkRecognitionSupport(request(language), context.mainExecutor,
          object : RecognitionSupportCallback {
            override fun onSupportResult(support: RecognitionSupport) {
              main.removeCallbacks(timeout)
              finish(support.installedOnDeviceLanguages.any { it.equals(language, ignoreCase = true) })
            }

            override fun onError(error: Int) {
              main.removeCallbacks(timeout)
              finish(false)
            }
          }
        )
      } catch (_: RuntimeException) {
        main.removeCallbacks(timeout)
        finish(false)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("start") { id: String, language: String, local: Boolean ->
      release(cancel = true)
      val context = appContext.reactContext
      if (context == null) {
        emit(id, "error", "unavailable")
        return@AsyncFunction
      }
      if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        emit(id, "error", "permission")
        return@AsyncFunction
      }

      try {
        val next = when {
          local && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(context) ->
              SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
          !local && SpeechRecognizer.isRecognitionAvailable(context) ->
            SpeechRecognizer.createSpeechRecognizer(context)
          else -> null
        }
        if (next == null) {
          emit(id, "error", "unavailable")
          return@AsyncFunction
        }
        recognizer = next
        activeId = id
        next.setRecognitionListener(listener(id))
        next.startListening(request(language))
      } catch (_: RuntimeException) {
        release(cancel = true)
        emit(id, "error", "unavailable")
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") { id: String ->
      if (activeId == id) recognizer?.stopListening()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("cancel") { id: String ->
      if (activeId == id) release(cancel = true)
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      main.post { release(cancel = true) }
    }
  }

  private fun request(language: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
  }

  private fun release(cancel: Boolean) {
    val previous = recognizer
    recognizer = null
    activeId = null
    if (cancel) previous?.cancel()
    previous?.destroy()
  }

  private fun emit(id: String, type: String, value: String = "") {
    sendEvent("onDictation", mapOf("id" to id, "type" to type, "value" to value))
  }

  private fun listener(id: String) = object : RecognitionListener {
    override fun onReadyForSpeech(params: Bundle?) {
      if (activeId == id) emit(id, "ready")
    }

    override fun onBeginningOfSpeech() = Unit
    override fun onRmsChanged(rmsdB: Float) = Unit
    override fun onBufferReceived(buffer: ByteArray?) = Unit
    override fun onEndOfSpeech() {
      if (activeId == id) emit(id, "processing")
    }

    override fun onError(error: Int) {
      if (activeId != id) return
      val code = when (error) {
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "noSpeech"
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "language"
        else -> "unavailable"
      }
      release(cancel = false)
      emit(id, "error", code)
    }

    override fun onResults(results: Bundle?) {
      if (activeId != id) return
      val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
      release(cancel = false)
      emit(id, "final", text)
      emit(id, "end")
    }

    override fun onPartialResults(partialResults: Bundle?) {
      if (activeId != id) return
      val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
      if (text != null) emit(id, "partial", text)
    }

    override fun onEvent(eventType: Int, params: Bundle?) = Unit
  }
}
