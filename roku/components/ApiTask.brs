sub init()
    m.top.functionName = "callServer"
end sub

sub callServer()
    body = m.top.request
    if body = invalid then body = {}
    port = CreateObject("roMessagePort")
    xfer = CreateObject("roUrlTransfer")
    xfer.SetMessagePort(port)
    xfer.SetUrl(TvApiUrl())
    xfer.SetCertificatesFile("common:/certs/ca-bundle.crt")
    xfer.InitClientCertificates()
    xfer.EnableEncodings(true)
    xfer.RetainBodyOnError(true)
    xfer.AddHeader("Content-Type", "application/json")
    xfer.AddHeader("apikey", TvApiKey())
    result = { ok: false, code: 0, data: invalid }
    if xfer.AsyncPostFromString(FormatJson(body))
        msg = wait(25000, port)
        if type(msg) = "roUrlEvent"
            result.code = msg.GetResponseCode()
            text = msg.GetString()
            if text <> invalid and text <> "" then result.data = ParseJson(text)
            result.ok = result.code >= 200 and result.code < 300
        else
            xfer.AsyncCancel()
        end if
    end if
    m.top.response = result
end sub
