sub init()
    m.rows = m.top.FindNode("rows")
    m.loading = m.top.FindNode("loading")
    m.menu = m.top.FindNode("menu")
    m.menuButtons = m.top.FindNode("menuButtons")
    m.heroArt = m.top.FindNode("heroArt")
    m.heroCard = m.top.FindNode("heroCard")
    m.heroCardTitle = m.top.FindNode("heroCardTitle")
    m.eyebrow = m.top.FindNode("eyebrow")
    m.title = m.top.FindNode("title")
    m.meta = m.top.FindNode("meta")
    m.by = m.top.FindNode("by")
    m.why = m.top.FindNode("why")
    font = CreateObject("roSGNode", "Font")
    font.uri = "font:BoldSystemFontFile"
    font.size = 34
    m.rows.rowLabelFont = font
    m.rows.ObserveField("rowItemFocused", "onFocusMovie")
    m.rows.ObserveField("rowItemSelected", "onPick")
    m.menuButtons.ObserveField("buttonSelected", "onMenu")
    m.task = invalid
    m.data = invalid
    m.top.ObserveField("focusedChild", "onFocusChange")
end sub

' Home got focus from the scene: pass it to the rows (or the menu, if it's open).
sub onFocusChange()
    if m.top.HasFocus()
        if m.menu.visible
            m.menuButtons.SetFocus(true)
        else
            m.rows.SetFocus(true)
        end if
    end if
end sub

sub onToken()
    if m.top.token = "" then return
    load()
end sub

sub onReload()
    if m.top.reload and m.top.token <> "" then load()
end sub

sub load()
    m.loading.text = "Loading your movies..."
    m.loading.visible = (m.data = invalid)
    m.task = CallApi({ action: "home", token: m.top.token }, "onLoaded")
end sub

sub onLoaded()
    res = m.task.response
    if res = invalid then return
    if res.code = 401
        m.top.unlinked = true
        return
    end if
    if not res.ok or res.data = invalid
        if m.data = invalid
            m.loading.text = "Can't reach MovieMarkey right now. Press * and Refresh to try again."
            m.loading.visible = true
        end if
        return
    end if
    m.loading.visible = false
    m.data = res.data
    show(res.data)
end sub

' Builds the rows. Markey's #1 pick goes first in the first row, so the top of the screen shows it
' when the app opens.
sub show(data as Object)
    root = CreateObject("roSGNode", "ContentNode")
    first = true
    for each row in data.rows
        rowNode = root.CreateChild("ContentNode")
        rowNode.title = row.title
        items = row.items
        if first and data.hero <> invalid
            rowNode.title = "Markey's picks for you"
            addMovie(rowNode, data.hero, true)
        end if
        for each movie in items
            addMovie(rowNode, movie, false)
        end for
        first = false
    end for
    if first and data.hero <> invalid
        ' No rows at all, only the one big pick.
        rowNode = root.CreateChild("ContentNode")
        rowNode.title = "Markey's picks for you"
        addMovie(rowNode, data.hero, true)
    end if
    if root.GetChildCount() = 0
        m.loading.text = "Rate a few movies on the website and Markey will fill this up."
        m.loading.visible = true
        return
    end if
    focus = m.rows.rowItemFocused
    m.rows.content = root
    if focus <> invalid and focus.Count() = 2 and focus[0] < root.GetChildCount() and focus[0] > 0
        m.rows.jumpToRowItem = focus
    end if
    if not m.menu.visible then m.rows.SetFocus(true)
    onFocusMovie()
end sub

sub addMovie(rowNode as Object, movie as Object, isTop as Boolean)
    item = rowNode.CreateChild("ContentNode")
    item.title = movie.title
    item.HDPosterUrl = movie.poster
    item.FHDPosterUrl = movie.poster
    item.AddFields({ movie: movie, isTop: isTop, tint: GenreColor(movie.genres) })
end sub

' The top of the screen follows the poster you're on.
sub onFocusMovie()
    content = m.rows.content
    focus = m.rows.rowItemFocused
    if content = invalid or focus = invalid or focus.Count() < 2 then return
    row = content.GetChild(focus[0])
    if row = invalid then return
    item = row.GetChild(focus[1])
    if item = invalid then return
    movie = item.movie
    if item.isTop
        m.eyebrow.text = "MARKEY'S PICK FOR YOU"
    else
        m.eyebrow.text = UCase(row.title)
    end if
    m.title.text = movie.title
    line = MetaLine(movie)
    guess = GuessText(movie.score)
    if guess <> "" then line = guess + "    " + line
    m.meta.text = line
    m.by.text = ByLine(movie)
    m.why.text = movie.why
    if movie.poster <> invalid and movie.poster <> ""
        m.heroArt.uri = movie.poster
        m.heroArt.visible = true
        m.heroCard.visible = false
        m.heroCardTitle.visible = false
    else
        m.heroArt.visible = false
        m.heroCard.color = item.tint
        m.heroCard.visible = true
        m.heroCardTitle.text = movie.title
        m.heroCardTitle.visible = true
    end if
end sub

sub onPick()
    content = m.rows.content
    pick = m.rows.rowItemSelected
    if content = invalid or pick = invalid then return
    item = content.GetChild(pick[0]).GetChild(pick[1])
    if item <> invalid then m.top.selected = item.movie
end sub

sub openMenu()
    m.menu.visible = true
    m.menuButtons.SetFocus(true)
end sub

sub closeMenu()
    m.menu.visible = false
    m.rows.SetFocus(true)
end sub

sub onMenu()
    choice = m.menuButtons.buttonSelected
    closeMenu()
    if choice = 0
        m.loading.text = "Refreshing..."
        load()
    else if choice = 1
        ' Forget this TV's key. The website's "Unlink all TVs" also works from anywhere.
        m.top.unlinked = true
    end if
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if key = "options"
        if m.menu.visible then closeMenu() else openMenu()
        return true
    end if
    if key = "back" and m.menu.visible
        closeMenu()
        return true
    end if
    return false
end function
