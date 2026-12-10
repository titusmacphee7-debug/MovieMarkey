' MovieMarkey for Roku. The TV shows your MovieMarkey Home: Markey's picks, Up next and your rows.
' Everything is worked out by the website's server (supabase/functions/tv); the TV only shows it.
'
' Screens (roku/components):
'   LinkView     a code to type on the website, so this TV can see your movies
'   HomeView     the big pick at the top, rows of posters below (like a streaming app)
'   DetailsView  one movie: description, Mark it / Remove
sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.SetMessagePort(port)
    screen.CreateScene("MainScene")
    screen.Show()
    while true
        msg = wait(0, port)
        if type(msg) = "roSGScreenEvent" and msg.IsScreenClosed() then return
    end while
end sub
