sub init()
    m.kb = m.top.FindNode("kb")
    m.grid = m.top.FindNode("grid")
    m.status = m.top.FindNode("status")
    m.info = m.top.FindNode("info")
    m.wait = m.top.FindNode("wait")
    m.top.FindNode("heading").font = SiteFont("title", 84)
    m.top.FindNode("tip").font = SiteFont("body", 26)
    m.status.font = SiteFont("body", 30)
    m.info.font = SiteFont("bold", 30)
    m.kb.ObserveField("text", "onTyped")
    m.wait.ObserveField("fire", "onSearch")
    m.grid.ObserveField("itemFocused", "onFocusMovie")
    m.grid.ObserveField("itemSelected", "onPick")
    m.top.ObserveField("focusedChild", "onFocusChange")
    m.task = invalid
    m.items = []
end sub

sub onActive()
end sub

sub onFocusChange()
    if m.top.HasFocus() then m.kb.SetFocus(true)
end sub

' Wait a moment after each letter, so it searches once you pause typing.
sub onTyped()
    m.wait.control = "stop"
    m.wait.control = "start"
end sub

sub onSearch()
    q = m.kb.text.Trim()
    if q = ""
        m.grid.content = invalid
        m.items = []
        m.status.text = "Results show up here as you type."
        m.info.text = ""
        return
    end if
    m.status.text = "Searching..."
    m.task = CallApi({ action: "search", token: m.top.token, q: q }, "onResults")
end sub

sub onResults()
    res = m.task.response
    if res = invalid then return
    if res.code = 401
        m.top.unlinked = true
        return
    end if
    if not res.ok or res.data = invalid
        m.status.text = "Can't reach MovieMarkey right now. Try again in a minute."
        return
    end if
    m.items = res.data.items
    root = CreateObject("roSGNode", "ContentNode")
    for each movie in m.items
        item = root.CreateChild("ContentNode")
        item.title = movie.title
        item.HDPosterUrl = movie.poster
        item.AddFields({ movie: movie, tint: GenreColor(movie.genres) })
    end for
    m.grid.content = root
    if m.items.Count() = 0
        m.status.text = "No movies called that. Try fewer letters."
    else
        m.status.text = NumText(m.items.Count()) + " found. Press Right to look through them."
    end if
end sub

sub onFocusMovie()
    i = m.grid.itemFocused
    if i < 0 or i >= m.items.Count() then return
    movie = m.items[i]
    line = movie.title
    meta = MetaLine(movie)
    if meta <> "" then line = line + "    " + meta
    m.info.text = line
end sub

sub onPick()
    i = m.grid.itemSelected
    if i >= 0 and i < m.items.Count() then m.top.selected = m.items[i]
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if (key = "right" or key = "play") and m.kb.IsInFocusChain() and m.items.Count() > 0
        m.grid.SetFocus(true)
        onFocusMovie()
        return true
    end if
    if key = "left" and m.grid.HasFocus()
        m.kb.SetFocus(true)
        return true
    end if
    return false
end function
