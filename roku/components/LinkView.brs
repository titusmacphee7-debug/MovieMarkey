sub init()
    m.code = m.top.FindNode("code")
    m.status = m.top.FindNode("status")
    m.steps = m.top.FindNode("steps")
    m.poll = m.top.FindNode("poll")
    m.poll.ObserveField("fire", "onPoll")
    m.retry = m.top.FindNode("retry")
    m.retry.ObserveField("fire", "onStart")
    m.steps.text = "1.  On your phone or computer, open " + SiteShort() + " and sign in." + Chr(10) + "2.  Tap the gear (Settings), then Watch on your TV." + Chr(10) + "3.  Type this code:"
    m.link = invalid
    m.task = invalid
    ' The website's fonts (source/util.brs SiteFont)
    m.top.FindNode("heading").font = SiteFont("title", 84)
    m.steps.font = SiteFont("body", 34)
    m.code.font = SiteFont("title", 128)
    m.status.font = SiteFont("body", 30)
end sub

' Ask the server for a new code.
sub onStart()
    m.poll.control = "stop"
    m.code.text = "......"
    m.status.text = "Getting a code..."
    m.task = CallApi({ action: "start" }, "onCode")
end sub

sub onCode()
    res = m.task.response
    if res = invalid or not res.ok or res.data = invalid or res.data.code = invalid
        m.status.text = "Can't reach MovieMarkey. Check the TV's internet. Trying again..."
        m.retry.control = "start"
        return
    end if
    m.link = { code: res.data.code, secret: res.data.secret }
    ' Spaces between letters make the code easier to read from the couch.
    shown = ""
    for i = 1 to Len(m.link.code)
        if i > 1 then shown = shown + " "
        shown = shown + Mid(m.link.code, i, 1)
    end for
    m.code.text = shown
    m.status.text = "Waiting for you to type the code... (it changes every 15 minutes)"
    m.poll.control = "start"
end sub

' Every few seconds: has someone typed the code yet?
sub onPoll()
    if m.link = invalid then return
    if m.task <> invalid and m.task.state = "run" then return
    m.task = CallApi({ action: "poll", code: m.link.code, secret: m.link.secret }, "onPollDone")
end sub

sub onPollDone()
    res = m.task.response
    if res = invalid or res.data = invalid then return
    if res.ok and res.data.status = "linked" and res.data.token <> invalid
        m.poll.control = "stop"
        m.status.text = "Linked! Loading your movies..."
        m.top.token = res.data.token
    else if res.code = 404 or res.code = 410
        ' The code ran out: get a fresh one.
        onStart()
    end if
end sub
