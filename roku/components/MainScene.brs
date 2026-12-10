sub init()
    m.top.backgroundColor = "0x140A10FF"
    m.top.backgroundUri = ""
    m.link = m.top.FindNode("link")
    m.home = m.top.FindNode("home")
    m.details = m.top.FindNode("details")
    m.link.ObserveField("token", "onLinked")
    m.home.ObserveField("selected", "onSelected")
    m.home.ObserveField("unlinked", "onUnlinked")
    m.details.ObserveField("closed", "onDetailsClosed")
    m.details.ObserveField("unlinked", "onUnlinked")
    token = LoadToken()
    if token = ""
        showLink()
    else
        showHome(token)
    end if
end sub

sub showLink()
    m.home.visible = false
    m.details.visible = false
    m.link.visible = true
    m.link.start = true
    m.link.SetFocus(true)
end sub

sub showHome(token as String)
    m.link.visible = false
    m.details.visible = false
    m.home.visible = true
    m.home.token = token
    m.home.SetFocus(true)
end sub

' The link screen got a key for this TV: keep it and go Home.
sub onLinked()
    token = m.link.token
    if token = "" then return
    SaveToken(token)
    showHome(token)
end sub

' A poster was picked on Home: open its details on top.
sub onSelected()
    movie = m.home.selected
    if movie = invalid then return
    m.details.token = m.home.token
    m.details.movie = movie
    m.details.visible = true
    m.details.SetFocus(true)
end sub

sub onDetailsClosed()
    if not m.details.closed then return
    m.details.visible = false
    if m.details.changed then m.home.reload = true
    m.home.SetFocus(true)
end sub

' The server no longer knows this TV (unlinked from the website, or from the Options menu).
sub onUnlinked()
    SaveToken("")
    m.home.token = ""
    showLink()
end sub
